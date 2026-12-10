import re
from datetime import date, datetime
from typing import Annotated

from email_validator import EmailNotValidError, validate_email
from pydantic import BaseModel, BeforeValidator, StringConstraints

# Trimmed, then 1-100 characters: the column is VARCHAR(100).
SalesPersonName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]

PHONE_ERROR = "Enter a phone number like 98765 43210."
EMAIL_ERROR = "Enter an email like ravi@example.com."

# Digits, spaces, "+", "-" and brackets, as people write an Indian mobile or
# landline: "98765 43210", "+91 98765-43210", "(022) 2345 6789".
_PHONE_CHARACTERS = re.compile(r"[0-9 +()\-]+")


def _blank_is_none(value):
    """Trimmed; an empty field is "none", not an error."""
    if isinstance(value, str):
        value = value.strip()
        return value or None
    return value


def _check_phone(value):
    """At least 10 digits and nothing but phone characters (#1551).

    The share on WhatsApp builds its link from this number, so a number with
    letters or too few digits is refused here rather than sending the report to
    a stranger. Kept as typed: the WhatsApp link reads the digits out of it.
    """
    value = _blank_is_none(value)
    if value is None:
        return None
    if not isinstance(value, str) or len(value) > 20 or not _PHONE_CHARACTERS.fullmatch(value):
        raise ValueError(PHONE_ERROR)
    if sum(ch.isdigit() for ch in value) < 10:
        raise ValueError(PHONE_ERROR)
    return value


def _check_email(value):
    """One address (no "Name <address>"), with a dotted domain: "ravi@gmail" is refused."""
    value = _blank_is_none(value)
    if value is None:
        return None
    if not isinstance(value, str) or len(value) > 254:
        raise ValueError(EMAIL_ERROR)
    try:
        return validate_email(value, check_deliverability=False).normalized
    except EmailNotValidError:
        raise ValueError(EMAIL_ERROR) from None


SalesPersonPhone = Annotated[str | None, BeforeValidator(_check_phone)]
SalesPersonEmail = Annotated[str | None, BeforeValidator(_check_email)]


class SalesPersonCreate(BaseModel):
    name: SalesPersonName
    # Both optional (#1551): left out, null and blank all mean "none".
    phone: SalesPersonPhone = None
    email: SalesPersonEmail = None


class SalesPersonUpdate(BaseModel):
    """Rename, change the contacts, deactivate or reactivate.

    A field left out stays as it is. For phone and email, null or blank clears it.
    """

    name: SalesPersonName | None = None
    phone: SalesPersonPhone = None
    email: SalesPersonEmail = None
    is_active: bool | None = None


class SalesPersonOut(BaseModel):
    id: int
    name: str
    phone: str | None = None
    email: str | None = None
    is_active: bool
    created_at: datetime | None = None
    updated_at: datetime | None = None

    class Config:
        from_attributes = True


class SalesPersonTotals(BaseModel):
    """Money figures for a set of bills. `balance` is the sum of each bill's own
    remaining amount, which never goes below zero on a bill."""

    bills: int
    billed: float
    credit_notes: float
    received: float
    tds: float
    balance: float


class SalesPersonSummaryRow(SalesPersonTotals):
    # Null on the one row for bills that have no sales person.
    sales_person_id: int | None = None
    name: str | None = None
    is_active: bool | None = None


class SalesPersonSummaryOut(BaseModel):
    date_from: date | None = None
    date_to: date | None = None
    rows: list[SalesPersonSummaryRow]
    totals: SalesPersonTotals


class SalesPersonInvoiceRow(BaseModel):
    invoice_id: int
    invoice_number: str | None = None
    invoice_date: datetime
    ledger_id: int | None = None
    ledger_name: str | None = None
    total_amount: float
    credit_notes: float
    received: float
    tds: float
    balance: float
    payment_status: str


class SalesPersonInvoicesOut(BaseModel):
    # All three null on /sales-persons/none/invoices: the bills with no sales person.
    sales_person_id: int | None = None
    name: str | None = None
    is_active: bool | None = None
    date_from: date | None = None
    date_to: date | None = None
    items: list[SalesPersonInvoiceRow]
    total: int
    page: int
    page_size: int
    total_pages: int
    # Over every bill in the filtered set, not only this page.
    totals: SalesPersonTotals
