"""Full invoice details as an Excel file (#1579): one row per bill item.

The file has one sheet per kind of document ("Sales", "Purchases", "Credit
notes"). Each sheet is a :class:`Sheet`: a title and its columns, where a column
knows its heading, its width, how its cells are stored and how to read its value
off a row. The writer knows nothing about invoices, so the credit notes sheet is
one more ``Sheet`` with its own row type.

Amounts are the ones saved on the bill, never Quantity x Rate worked out again:
they differ when there is a discount or the rate includes GST. Invoice Total and
Adjustment are on each bill's first row only, so a plain SUM of any money column
is right, and a bill's Item Totals plus its Adjustment equal its Invoice Total.

The workbook is written in openpyxl's write-only mode: rows go straight to the
file as they are made instead of being held as a sheet in memory.
"""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass
from datetime import date
from decimal import Decimal
from io import BytesIO
from typing import Any, Callable, Iterable, Iterator

from openpyxl import Workbook
from openpyxl.cell import WriteOnlyCell
from openpyxl.cell.cell import ILLEGAL_CHARACTERS_RE
from openpyxl.styles import Alignment, Border, Font, Side
from openpyxl.utils import get_column_letter

from src.models.credit_note import CreditNote, CreditNoteItem
from src.models.invoice import Invoice, InvoiceItem
from src.services.invoice_discounts import item_discount_amount

XLSX_MEDIA_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"

# How a column's cells are stored.
TEXT = "text"  # a string, never a formula (HSN/SAC, GSTIN and bill numbers keep a leading zero)
DATE = "date"  # a real Excel date, shown DD-MM-YYYY
MONEY = "money"  # a number shown with 2 decimals, no currency sign
NUMBER = "number"  # a number with no forced decimals (24, 2.5)

_FORMULA_LEADS = ("=", "+", "-", "@")

_HEADING_FONT = Font(bold=True)
_HEADING_BORDER = Border(bottom=Side(style="thick"))
# Headings are the only cells that wrap: "Supplier Invoice Number" in a column
# sized for the bill numbers under it.
_HEADING_ALIGNMENT = Alignment(wrap_text=True, vertical="bottom")
_NUMBER_ALIGNMENT = Alignment(horizontal="right")
_CANCELLED_FONT = Font(color="FF808080", strike=True)


@dataclass(frozen=True)
class Column:
    heading: str
    width: float
    kind: str
    value: Callable[[Any], Any]


@dataclass(frozen=True)
class Sheet:
    title: str
    columns: tuple[Column, ...]


# ---------------------------------------------------------------------------
# Rows
# ---------------------------------------------------------------------------

def _dec(value) -> Decimal:
    return Decimal(str(value or 0))


@dataclass(frozen=True)
class ItemRow:
    """One bill item, with what its row needs from the bill and the product."""

    invoice: Invoice
    item: InvoiceItem
    first: bool
    item_name: str
    unit: str
    discount: Decimal
    adjustment: Decimal

    @property
    def cancelled(self) -> bool:
        return self.invoice.status == "cancelled"


def line_discount(invoice: Invoice, item: InvoiceItem) -> Decimal:
    """Rupees taken off the item before GST: its own discount plus its share of a bill discount.

    A bill discount taken after GST (bills saved before #1154) is on no line; it
    shows in the bill's Adjustment instead.
    """
    own = item_discount_amount(item, tax_inclusive=bool(invoice.tax_inclusive)) if item.discount_type else Decimal("0")
    return own + _dec(item.bill_discount_amount)


def item_rows(invoices: Iterable[Invoice], products: dict[int, tuple[str | None, str | None]]) -> Iterator[ItemRow]:
    """The rows of ``invoices``, in the order given, items in the order they are on the bill.

    ``products`` maps a product id to its (name, unit).
    """
    for invoice in invoices:
        items = sorted(invoice.items or [], key=lambda item: item.id)
        if not items:
            continue
        # Round off, TCS, or a bill discount taken after GST: whatever the bill's
        # total has that its items do not.
        adjustment = _dec(invoice.total_amount) - sum((_dec(item.line_total) for item in items), Decimal("0"))
        for index, item in enumerate(items):
            name, unit = products.get(item.product_id, (None, None))
            yield ItemRow(
                invoice=invoice,
                item=item,
                first=index == 0,
                item_name=name or item.description or "",
                unit=unit or "",
                discount=line_discount(invoice, item),
                adjustment=adjustment,
            )


@dataclass(frozen=True)
class CreditNoteRow:
    """One credit note item, with what its row needs from the note and the bill it reverses."""

    note: CreditNote
    item: CreditNoteItem
    first: bool
    item_name: str
    hsn: str
    original_number: str
    party_name: str
    party_gstin: str
    cgst: Decimal
    sgst: Decimal
    igst: Decimal

    @property
    def cancelled(self) -> bool:
        return self.note.status == "cancelled"

    @property
    def item_total(self) -> Decimal:
        """The line and the TCS it reverses, so a note's rows add up to its total."""
        return _dec(self.item.line_total) + _dec(self.item.tcs_amount)


def _split_tax(note: CreditNote, item: CreditNoteItem) -> tuple[Decimal, Decimal, Decimal]:
    """The item's tax as (CGST, SGST, IGST). Only the item's total tax is saved.

    A note follows the bill it reverses: all IGST on an interstate one, else half
    and half. The second half is what is left, so the two always add up to the tax.
    """
    tax = _dec(item.tax_amount)
    if _dec(note.igst_amount):
        return Decimal("0"), Decimal("0"), tax
    cgst = (tax / 2).quantize(Decimal("0.01"))
    return cgst, tax - cgst, Decimal("0")


def credit_note_rows(
    notes: Iterable[CreditNote],
    invoices: dict[int, Invoice],
    products: dict[int, tuple[str | None, str | None]],
) -> Iterator[CreditNoteRow]:
    """The rows of ``notes``, in the order given, items in the order they are on the note.

    ``invoices`` maps an invoice id to the bill a note item reverses; ``products``
    maps a product id to its (name, unit).
    """
    for note in notes:
        items = sorted(note.items or [], key=lambda item: item.id)
        for index, item in enumerate(items):
            original = invoices.get(item.invoice_id)
            source = item.invoice_item
            name, _ = products.get(item.product_id, (None, None))
            cgst, sgst, igst = _split_tax(note, item)
            yield CreditNoteRow(
                note=note,
                item=item,
                first=index == 0,
                item_name=name or (source.description if source else None) or "",
                hsn=((source.hsn_sac if source else None) or "").strip(),
                original_number=original.invoice_number if original else "",
                # The party as it was written on the bill, as the GSTR-1 CSV does.
                party_name=(original.ledger_name if original else None) or (note.ledger.name if note.ledger else "") or "",
                party_gstin=(original.ledger_gst if original else None) or "",
                cgst=cgst,
                sgst=sgst,
                igst=igst,
            )


# ---------------------------------------------------------------------------
# Sheets
# ---------------------------------------------------------------------------

def _amount(value) -> float:
    # Saved amounts have 2 decimals, which a float holds exactly enough to print
    # back the same; floats also write much faster than Decimals.
    return float(_dec(value))


def _number(value) -> int | float:
    number = _dec(value)
    return int(number) if number == number.to_integral_value() else float(number)


def _negative(value) -> float:
    """A credit note's amount, minus: like the GSTR-1 CSV, so a column adds up to what is filed."""
    # 0.0 - 0.0, not -0.0: a zero must not show as "-0.00".
    return 0.0 - float(_dec(value))


def _invoice_date(row: ItemRow) -> date | None:
    return row.invoice.invoice_date.date() if row.invoice.invoice_date else None


def _item_columns() -> tuple[Column, ...]:
    """Item Name to Status: the same on the Sales and Purchases sheets."""
    return (
        Column("Item Name", 28, TEXT, lambda row: row.item_name),
        Column("HSN/SAC", 10, TEXT, lambda row: row.item.hsn_sac),
        Column("Quantity", 10, NUMBER, lambda row: _number(row.item.quantity)),
        Column("Unit", 9, TEXT, lambda row: row.unit),
        Column("Rate", 11, MONEY, lambda row: _amount(row.item.unit_price)),
        Column("Discount", 10, MONEY, lambda row: _amount(row.discount)),
        Column("GST Rate (%)", 8, NUMBER, lambda row: _number(row.item.gst_rate)),
        Column("Taxable Value", 13, MONEY, lambda row: _amount(row.item.taxable_amount)),
        Column("CGST", 11, MONEY, lambda row: _amount(row.item.cgst_amount)),
        Column("SGST", 11, MONEY, lambda row: _amount(row.item.sgst_amount)),
        Column("IGST", 11, MONEY, lambda row: _amount(row.item.igst_amount)),
        Column("Item Total", 13, MONEY, lambda row: _amount(row.item.line_total)),
        Column("Invoice Total", 13, MONEY, lambda row: _amount(row.invoice.total_amount) if row.first else None),
        Column("Adjustment", 12, MONEY, lambda row: _amount(row.adjustment) if row.first else None),
        Column("Rate Includes GST", 9, TEXT, lambda row: "Yes" if row.invoice.tax_inclusive else "No"),
        Column("Status", 11, TEXT, lambda row: "Cancelled" if row.cancelled else "Active"),
    )


SALES_SHEET = Sheet(
    "Sales",
    (
        Column("Invoice Date", 12, DATE, _invoice_date),
        Column("Invoice Number", 17, TEXT, lambda row: row.invoice.invoice_number),
        Column("Customer Name", 26, TEXT, lambda row: row.invoice.ledger_name),
        Column("Customer GSTIN", 18, TEXT, lambda row: row.invoice.ledger_gst),
        *_item_columns(),
    ),
)

PURCHASES_SHEET = Sheet(
    "Purchases",
    (
        Column("Invoice Date", 12, DATE, _invoice_date),
        Column("Invoice Number", 17, TEXT, lambda row: row.invoice.invoice_number),
        Column("Supplier Invoice Number", 17, TEXT, lambda row: row.invoice.supplier_invoice_number),
        Column("Supplier Name", 26, TEXT, lambda row: row.invoice.ledger_name),
        Column("Supplier GSTIN", 18, TEXT, lambda row: row.invoice.ledger_gst),
        *_item_columns(),
    ),
)

CREDIT_NOTES_SHEET = Sheet(
    "Credit notes",
    (
        Column("Credit Note Date", 12, DATE, lambda row: row.note.credit_note_date.date() if row.note.credit_note_date else None),
        Column("Credit Note Number", 18, TEXT, lambda row: row.note.credit_note_number),
        Column("Original Invoice Number", 17, TEXT, lambda row: row.original_number),
        Column("Customer Name", 26, TEXT, lambda row: row.party_name),
        Column("Customer GSTIN", 18, TEXT, lambda row: row.party_gstin),
        Column("Item Name", 28, TEXT, lambda row: row.item_name),
        Column("HSN/SAC", 10, TEXT, lambda row: row.hsn),
        # Like every amount on the sheet, minus: the units that came back.
        Column("Quantity", 10, NUMBER, lambda row: -_number(row.item.quantity) if _dec(row.item.quantity) else 0),
        Column("GST Rate (%)", 8, NUMBER, lambda row: _number(row.item.gst_rate)),
        Column("Taxable Value", 13, MONEY, lambda row: _negative(row.item.taxable_amount)),
        Column("CGST", 11, MONEY, lambda row: _negative(row.cgst)),
        Column("SGST", 11, MONEY, lambda row: _negative(row.sgst)),
        Column("IGST", 11, MONEY, lambda row: _negative(row.igst)),
        Column("Item Total", 13, MONEY, lambda row: _negative(row.item_total)),
        # On the note's first row only, like Invoice Total on the other sheets.
        Column("Credit Note Total", 13, MONEY, lambda row: _negative(row.note.total_amount) if row.first else None),
    ),
)

# A bill's voucher type -> its sheet, in the order the sheets appear in the file.
INVOICE_SHEETS: dict[str, Sheet] = {"sales": SALES_SHEET, "purchase": PURCHASES_SHEET}


# ---------------------------------------------------------------------------
# Writing
# ---------------------------------------------------------------------------

def _text(value) -> str | None:
    if value is None:
        return None
    # Control characters cannot be stored in an .xlsx at all.
    text = ILLEGAL_CHARACTERS_RE.sub("", str(value))
    return text or None


def _heading(worksheet, heading: str) -> WriteOnlyCell:
    cell = WriteOnlyCell(worksheet, value=heading)
    cell.font = _HEADING_FONT
    cell.border = _HEADING_BORDER
    cell.alignment = _HEADING_ALIGNMENT
    return cell


def _cell(worksheet, kind: str, value, cancelled: bool) -> WriteOnlyCell:
    if kind == TEXT:
        value = _text(value)
    cell = WriteOnlyCell(worksheet, value=value)
    if kind == TEXT:
        if value is not None:
            # openpyxl takes a string starting with "=" for a formula. Stored as
            # a string, a name like "=HYPERLINK(...)" or "+91..." is only text.
            cell.data_type = "s"
            if value.startswith(_FORMULA_LEADS):
                # And stays text if someone edits the cell in Excel.
                cell.quotePrefix = True
    elif kind == DATE:
        cell.number_format = "DD-MM-YYYY"
    elif kind == MONEY:
        cell.number_format = "0.00"
        cell.alignment = _NUMBER_ALIGNMENT
    elif kind == NUMBER:
        cell.alignment = _NUMBER_ALIGNMENT
    if cancelled:
        cell.font = _CANCELLED_FONT
    return cell


def write_workbook(sheets: Iterable[tuple[Sheet, Iterable[Any]]]) -> bytes:
    """An .xlsx with one sheet per ``(sheet, rows)``; a sheet with no rows has its headings only.

    Each row must have a ``cancelled`` attribute: a cancelled row is grey with a
    line through it.
    """
    workbook = Workbook(write_only=True)
    for sheet, rows in sheets:
        worksheet = workbook.create_sheet(sheet.title)
        for index, column in enumerate(sheet.columns, start=1):
            worksheet.column_dimensions[get_column_letter(index)].width = column.width
        worksheet.freeze_panes = "A2"
        worksheet.append([_heading(worksheet, column.heading) for column in sheet.columns])
        for row in rows:
            cancelled = bool(row.cancelled)
            worksheet.append([_cell(worksheet, column.kind, column.value(row), cancelled) for column in sheet.columns])
    buffer = BytesIO()
    workbook.save(buffer)
    return buffer.getvalue()


# ---------------------------------------------------------------------------
# File name
# ---------------------------------------------------------------------------

def company_slug(name: str | None) -> str:
    """``Kumar Traders`` -> ``kumar-traders``: ASCII, lower case, dashes."""
    ascii_name = unicodedata.normalize("NFKD", name or "").encode("ascii", "ignore").decode()
    slug = re.sub(r"[^a-z0-9]+", "-", ascii_name.lower()).strip("-")
    return slug or "company"


def export_filename(company_name: str | None, start: date, end: date) -> str:
    return f"invoice-items_{company_slug(company_name)}_{start.isoformat()}_{end.isoformat()}.xlsx"
