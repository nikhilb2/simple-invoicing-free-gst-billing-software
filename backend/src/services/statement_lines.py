"""The words of a ledger statement's lines, shared by the PDF and the CSV (#1943).

A bill says whether it is paid, and a payment says which bills it was made
against. Both downloads take the text from here, so they cannot disagree.
"""

from dataclasses import dataclass

from src.core.currency import format_currency
from src.schemas.ledger import LedgerStatementEntry, LedgerStatementInvoiceAllocation

_STATUS_LABELS = {"paid": "Paid", "partial": "Part paid", "unpaid": "Unpaid"}


@dataclass(frozen=True)
class StatementLine:
    """`before` + `status` + `after` is the whole line; the PDF colours `status`."""

    before: str
    status: str = ""
    after: str = ""

    def __str__(self) -> str:
        return f"{self.before}{self.status}{self.after}"


def bill_status_label(entry: LedgerStatementEntry) -> str:
    """`Paid`, `Part paid` or `Unpaid`; empty for a line that is not a bill."""
    return _STATUS_LABELS.get(entry.payment_status or "", "")


def _bill_number(allocation: LedgerStatementInvoiceAllocation) -> str | None:
    return allocation.supplier_invoice_number or allocation.invoice_number


def against_bill_numbers(entry: LedgerStatementEntry) -> list[str]:
    """The bills a payment was made against, by the supplier's number when there is one."""
    return [number for allocation in entry.invoice_allocations if (number := _bill_number(allocation))]


def statement_line(entry: LedgerStatementEntry, currency: str = "INR") -> StatementLine:
    """The Particulars text of one statement line."""
    status = bill_status_label(entry)
    if status:
        left = ""
        if entry.payment_status == "partial":
            left = f", {format_currency(entry.remaining_amount or 0, currency)} left"
        return StatementLine(f"{entry.particulars} · ", status, left)

    numbers = against_bill_numbers(entry)
    if not numbers:
        return StatementLine(entry.particulars)
    # Counted over every allocation: when a payment also covers a bill with no
    # number, the amount still shows this one did not take all of it.
    if len(entry.invoice_allocations) > 1:
        numbers = [
            f"{number} {format_currency(allocation.allocated_amount, currency)}"
            for allocation in entry.invoice_allocations
            if (number := _bill_number(allocation))
        ]
    return StatementLine(f"{entry.particulars} · for {', '.join(numbers)}")
