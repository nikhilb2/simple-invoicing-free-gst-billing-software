"""What the public page of a shared Sales by person report shows (#1551).

The link is fixed to one sales person, a period and a filter (All, Paid or Unpaid).
The figures are worked out when the page is opened, so a payment recorded later
shows up. The page shows only that person's bills: bill number, date, customer
name, amounts and status. No other sales person, and no customer phone, address
or GSTIN, items, cost or profit.

Bills are listed by bill date, oldest first. A long report shows the latest
``MAX_BILLS`` bills, still oldest to newest, and says the PDF has all of them.
"""

from __future__ import annotations

from datetime import date, datetime, timedelta, timezone

from sqlalchemy.orm import Session

from src.models.share_link import ShareLink
from src.services.sales_persons import find_sales_person, person_bill_rows

MAX_BILLS = 100
STATUS_FILTERS = ("all", "paid", "unpaid")
_IST = timezone(timedelta(hours=5, minutes=30))

_SHOWING = {
    "all": "All bills",
    "paid": "Paid bills",
    "unpaid": "Unpaid bills, including part paid",
}
_CHIP = {
    "paid": ("Paid", "paid"),
    "partial": ("Part paid", "partial"),
}


def normalise_status(value: str | None) -> str:
    return value if value in STATUS_FILTERS else "all"


def _day(value: date | datetime) -> str:
    return value.strftime("%d %b %Y")


def _money(value: float, currency: str, fmt) -> str:
    return fmt(float(value or 0), currency)


def _as_of(moment: datetime) -> str:
    """`07 Dec 2026, 2:40 pm`: when the page was opened."""
    hour = moment.hour % 12 or 12
    return f"{moment.strftime('%d %b %Y')}, {hour}:{moment.minute:02d} {'am' if moment.hour < 12 else 'pm'}"


def og_description(from_date: date, to_date: date, status: str) -> str:
    """`1 Dec 2026 to 7 Dec 2026 · Unpaid bills`. No amount: the page is live."""
    tail = {"all": "", "paid": " · Paid bills", "unpaid": " · Unpaid bills"}[normalise_status(status)]
    return f"{_day(from_date).lstrip('0')} to {_day(to_date).lstrip('0')}{tail}"


def sales_report_view(db: Session, link: ShareLink, currency: str, fmt) -> dict | None:
    """The fields the public page draws, or None when the person or the dates are gone.

    ``fmt`` is the app's currency formatter, passed in so this module does not
    import the PDF templates.
    """
    person = find_sales_person(db, link.company_id, link.resource_id)
    if person is None or link.from_date is None or link.to_date is None:
        return None
    status = normalise_status(link.status_filter)
    rows, totals = person_bill_rows(db, link.company_id, person, link.from_date, link.to_date, status)
    shown = rows[-MAX_BILLS:]

    show_credit = bool(totals["credit_notes"])
    show_tds = bool(totals["tds"])
    bills = []
    for row in shown:
        label, kind = _CHIP.get(row["payment_status"], ("Unpaid", "unpaid"))
        bills.append(
            {
                "customer": row["ledger_name"] or "",
                "number": row["invoice_number"] or f"#{row['invoice_id']}",
                "date": _day(row["invoice_date"]),
                "chip": label,
                "chip_kind": kind,
                "billed": _money(row["total_amount"], currency, fmt),
                "received": _money(row["received"], currency, fmt),
                "credit_notes": _money(row["credit_notes"], currency, fmt) if row["credit_notes"] else "",
                "tds": _money(row["tds"], currency, fmt) if row["tds"] else "",
                "due": _money(row["balance"], currency, fmt),
            }
        )

    figures = [
        ("Billed", _money(totals["billed"], currency, fmt)),
        ("Received", _money(totals["received"], currency, fmt)),
        ("Still due", _money(totals["balance"], currency, fmt)),
    ]
    if show_credit:
        figures.append(("Credit notes", _money(totals["credit_notes"], currency, fmt)))
    if show_tds:
        figures.append(("TDS", _money(totals["tds"], currency, fmt)))

    count = len(rows)
    return {
        "person_name": person.name,
        "period": f"{_day(link.from_date)} – {_day(link.to_date)}",
        "showing": _SHOWING[status],
        "figures": figures,
        "bills": bills,
        "bill_count": count,
        "heading": f"{count} bill{'' if count == 1 else 's'}",
        "truncated_note": (
            f"Showing the latest {MAX_BILLS} of {count} bills. The PDF has all of them."
            if count > MAX_BILLS
            else ""
        ),
        "as_of": _as_of(datetime.now(_IST)),
        "og_description": og_description(link.from_date, link.to_date, status),
    }
