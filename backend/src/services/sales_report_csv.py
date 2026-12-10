"""Reports › Sales by person as a CSV file (#1551): what is on the screen, all pages.

The rows and totals come from ``summary_rows`` and ``person_bill_rows``, the same
code the page reads, so the file's totals are the screen's. Columns are fixed
(Credit notes and TDS stay even when all zero) so files compare across periods.
Text cells go through ``csv_text``, like the other exports, and the file is
UTF-8 with a BOM so Excel shows ₹ and Indian-language names correctly.
"""

import csv
import re
from datetime import date
from io import StringIO

from src.core.csv_safety import csv_text

NO_SALES_PERSON = "No sales person"
SUMMARY_COLUMNS = ["Sales person", "Bills", "Billed", "Credit notes", "Received", "TDS", "Still due"]
BILL_COLUMNS = ["Bill number", "Date", "Customer", "Amount", "Credit notes", "Received", "TDS", "Still due", "Status"]

# The Dashboard's and the page's words for a bill's payment status.
STATUS_WORDS = {"paid": "Paid", "partial": "Part paid", "unpaid": "Unpaid"}


def _amount(value) -> str:
    return f"{float(value or 0):.2f}"


def _figures(totals: dict) -> list[str]:
    return [_amount(totals[key]) for key in ("billed", "credit_notes", "received", "tds", "balance")]


def _encode(buffer: StringIO) -> bytes:
    # utf-8-sig: the BOM is what makes Excel read ₹ and non-Latin names correctly.
    return buffer.getvalue().encode("utf-8-sig")


def summary_name(row: dict) -> str:
    if row["sales_person_id"] is None:
        return NO_SALES_PERSON
    return f"{row['name']} (removed)" if row["is_active"] is False else row["name"]


def ordered_summary_rows(rows: list[dict]) -> list[dict]:
    """The page's order: active people, removed ones, then no sales person."""
    rank = {True: 0, False: 1, None: 2}
    return sorted(rows, key=lambda row: rank[row["is_active"] if row["sales_person_id"] is not None else None])


def summary_csv(rows: list[dict], totals: dict) -> bytes:
    """One line per person in the page's order (active, removed, no sales person), then Total."""
    ordered = ordered_summary_rows(rows)
    buffer = StringIO(newline="")
    writer = csv.writer(buffer)
    writer.writerow(SUMMARY_COLUMNS)
    for row in ordered:
        writer.writerow([csv_text(summary_name(row)), row["bills"], *_figures(row)])
    writer.writerow(["Total", totals["bills"], *_figures(totals)])
    return _encode(buffer)


def bills_csv(items: list[dict], totals: dict) -> bytes:
    """One line per bill in the page's order (oldest first), then Total."""
    buffer = StringIO(newline="")
    writer = csv.writer(buffer)
    writer.writerow(BILL_COLUMNS)
    for item in items:
        writer.writerow([
            csv_text(item["invoice_number"] or f"#{item['invoice_id']}"),
            item["invoice_date"].date().isoformat(),
            csv_text(item["ledger_name"]),
            _amount(item["total_amount"]),
            _amount(item["credit_notes"]),
            _amount(item["received"]),
            _amount(item["tds"]),
            _amount(item["balance"]),
            STATUS_WORDS.get(item["payment_status"], item["payment_status"]),
        ])
    bills = totals["bills"]
    writer.writerow([
        f"Total · {bills} bill{'' if bills == 1 else 's'}", "", "",
        _amount(totals["billed"]), _amount(totals["credit_notes"]), _amount(totals["received"]),
        _amount(totals["tds"]), _amount(totals["balance"]), "",
    ])
    return _encode(buffer)


def _slug(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "_", text.lower()).strip("_")


def csv_filename(who: str | None, date_from: date | None, date_to: date | None, status: str) -> str:
    """``sales_by_person_2026-12-01_2026-12-07.csv`` for everyone, or
    ``sales_report_ravi_kumar_2026-12-01_2026-12-07_unpaid.csv`` for one person.

    ASCII only, because it goes in a header; a name with no Latin letters
    (``रवि``) falls back to ``sales_person``.
    """
    period = f"{date_from or 'start'}_{date_to or 'today'}"
    suffix = "" if status == "all" else f"_{status}"
    if who is None:
        return f"sales_by_person_{period}{suffix}.csv"
    return f"sales_report_{_slug(who) or 'sales_person'}_{period}{suffix}.csv"
