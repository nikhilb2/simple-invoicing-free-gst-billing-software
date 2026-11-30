"""Repeat a sales bill every month (#1225).

No background job and no draft: a bill that repeats carries three fields, and when
``repeat_next_date`` is on or before today (India date) it is listed as due. The user
makes the next bill from the composer, which sends ``repeat_from_invoice_id``; that
create moves the three fields from the source to the new bill in the same
transaction, so the repeat always lives on the newest bill of the series.

The schedule never follows the date a bill was actually made: after a Create or a
Skip the next date is the previous due date plus one month, on the chosen day, so a
missed month shows up again straight away instead of being lost.
"""

from __future__ import annotations

import calendar
from datetime import date, datetime

from fastapi import HTTPException
from sqlalchemy.orm import Session

from src.models.invoice import Invoice
from src.models.product import Product
from src.schemas.invoice import InvoiceCreate, InvoiceRepeatIn
from src.services import gst_tax_service

# repeat_day 1-28 is that day of every month; 31 stands for the month's last day.
LAST_DAY = 31

NOT_SALES = "Only sales invoices can repeat every month."
SERIAL_ITEMS = "Not for bills with serial-numbered items. Each unit needs its own serial."
BAD_DAY = "Pick a day from 1 to 28, or the last day of the month."
UNTIL_BEFORE_BILL = "Pick a date after the bill date."


def india_today() -> date:
    # Looked up on the module each call, so a test can move "today" with one monkeypatch.
    return gst_tax_service.india_today()


def day_in_month(year: int, month: int, day: int) -> date:
    """The repeat day in that month: the day itself, or the month's last day for LAST_DAY."""
    if day == LAST_DAY:
        return date(year, month, calendar.monthrange(year, month)[1])
    return date(year, month, day)


def month_after(value: date, day: int) -> date:
    """The repeat day in the month after ``value``'s month."""
    year, month = (value.year + 1, 1) if value.month == 12 else (value.year, value.month + 1)
    return day_in_month(year, month, day)


def first_due_date(invoice_date: date, day: int) -> date:
    """A bill's first repeat is the chosen day in the month after the bill's own month."""
    return month_after(invoice_date, day)


def within_until(next_date: date | None, until: date | None) -> date | None:
    """The next date, or None when it falls after the stop date (the series ends)."""
    if next_date is None or (until is not None and next_date > until):
        return None
    return next_date


def set_repeat(invoice: Invoice, day: int | None, until: date | None, next_date: date | None) -> None:
    """Write the three fields together. No next date means the bill does not repeat."""
    if next_date is None:
        invoice.repeat_day = None
        invoice.repeat_until = None
        invoice.repeat_next_date = None
        return
    invoice.repeat_day = day
    invoice.repeat_until = until
    invoice.repeat_next_date = next_date


def clear_repeat(invoice: Invoice) -> None:
    set_repeat(invoice, None, None, None)


def as_date(value) -> date:
    """A bill's date: invoice_date is stored as a datetime, payloads carry a date."""
    return value.date() if isinstance(value, datetime) else value


def validate_repeat(
    db: Session,
    payload: InvoiceCreate,
    repeat: InvoiceRepeatIn,
    company_id: int,
    *,
    until_not_before: date,
) -> None:
    """The 400s: a sales bill, no serial-tracked line, a valid day, a stop date not before the bill."""
    if payload.voucher_type != "sales":
        raise HTTPException(status_code=400, detail=NOT_SALES)
    if not (1 <= repeat.day <= 28 or repeat.day == LAST_DAY):
        raise HTTPException(status_code=400, detail=BAD_DAY)
    product_ids = [line.product_id for line in payload.items]
    if product_ids and (
        db.query(Product.id)
        .filter(
            Product.company_id == company_id,
            Product.id.in_(product_ids),
            Product.track_serials.is_(True),
        )
        .first()
    ):
        raise HTTPException(status_code=400, detail=SERIAL_ITEMS)
    if repeat.until is not None and repeat.until < until_not_before:
        raise HTTPException(status_code=400, detail=UNTIL_BEFORE_BILL)


def already_made_message(source: Invoice) -> str:
    number = source.invoice_number or f"invoice {source.id}"
    return f"This month’s bill was already made from {number}. Open Invoice Feed to see it."


def lock_repeat_source(db: Session, source_id: int, company_id: int) -> Invoice:
    """The bill a new one is made from, row-locked and re-read, still carrying its repeat.

    Two tabs saving the same "Create bill" both reach this lock; the second waits for
    the first to commit, then reads the source with its repeat already moved to the
    first tab's bill and gets the 409. Taken before any stock moves, the order every
    invoice write uses (invoice row, then stock).
    """
    source = (
        db.query(Invoice)
        .filter(Invoice.id == source_id, Invoice.company_id == company_id)
        .populate_existing()
        .with_for_update()
        .first()
    )
    if source is None:
        raise HTTPException(status_code=404, detail=f"Invoice {source_id} not found")
    if source.status != "active" or source.repeat_next_date is None:
        raise HTTPException(status_code=409, detail=already_made_message(source))
    return source


def apply_repeat_on_create(
    db: Session,
    invoice: Invoice,
    payload: InvoiceCreate,
    company_id: int,
    source: Invoice | None,
) -> None:
    """Give a just-created bill its repeat, and take it off the source it was made from.

    Validation runs before the caller writes anything (see ``check_repeat_on_create``),
    so this only sets fields.
    """
    repeat = payload.repeat
    if source is not None:
        due = source.repeat_next_date
        clear_repeat(source)
        if repeat is None:
            # Unticked in the composer: this bill is made, and the series ends here.
            return
        set_repeat(invoice, repeat.day, repeat.until, within_until(month_after(due, repeat.day), repeat.until))
        return
    if repeat is None:
        return
    bill_date = as_date(invoice.invoice_date)
    set_repeat(invoice, repeat.day, repeat.until, within_until(first_due_date(bill_date, repeat.day), repeat.until))


def check_repeat_on_create(
    db: Session,
    payload: InvoiceCreate,
    company_id: int,
) -> Invoice | None:
    """Validate a create's repeat and lock its source. Returns the locked source, if any."""
    source = None
    if payload.repeat_from_invoice_id is not None:
        source = lock_repeat_source(db, payload.repeat_from_invoice_id, company_id)
    if payload.repeat is not None:
        # The bill made from a series is that series' bill for its due date, even
        # when it is made late, so its stop date is checked against the due date: a
        # December bill made on 2 Jan may still say "stop after 31 Dec".
        if source is not None:
            not_before = source.repeat_next_date
        else:
            not_before = payload.invoice_date or india_today()
        validate_repeat(db, payload, payload.repeat, company_id, until_not_before=not_before)
    return source


def apply_repeat_on_update(
    db: Session,
    invoice: Invoice,
    payload: InvoiceCreate,
    company_id: int,
) -> None:
    """An edit turns the repeat on or off, or changes its day or stop date.

    A payload that leaves ``repeat`` out (an older client, or an assistant's edit)
    leaves the repeat as it is; only an explicit ``null`` turns it off.
    """
    if "repeat" not in payload.model_fields_set:
        return
    repeat = payload.repeat
    if repeat is None:
        clear_repeat(invoice)
        return
    current_day = as_date(invoice.invoice_date) if invoice.invoice_date is not None else india_today()
    bill_date = payload.invoice_date or current_day
    validate_repeat(db, payload, repeat, company_id, until_not_before=bill_date)

    next_date = invoice.repeat_next_date
    if next_date is None:
        next_date = first_due_date(bill_date, repeat.day)
    elif repeat.day != invoice.repeat_day:
        # The new day in the same month as the current next date, even when that
        # day has already passed: then the bill is due now. Pushing it to the month
        # after would skip a month's bill (#1229 review).
        next_date = day_in_month(next_date.year, next_date.month, repeat.day)
    set_repeat(invoice, repeat.day, repeat.until, within_until(next_date, repeat.until))


def lock_repeating_invoice(db: Session, invoice_id: int, company_id: int) -> Invoice:
    invoice = (
        db.query(Invoice)
        .filter(Invoice.id == invoice_id, Invoice.company_id == company_id)
        .populate_existing()
        .with_for_update()
        .first()
    )
    if invoice is None:
        raise HTTPException(status_code=404, detail=f"Invoice {invoice_id} not found")
    if invoice.status != "active" or invoice.repeat_next_date is None:
        raise HTTPException(status_code=409, detail="This bill doesn’t repeat any more.")
    return invoice


def skip_month(invoice: Invoice) -> None:
    """Skip the due month: the next date moves one month on, or the series ends."""
    next_date = month_after(invoice.repeat_next_date, invoice.repeat_day)
    set_repeat(invoice, invoice.repeat_day, invoice.repeat_until, within_until(next_date, invoice.repeat_until))
