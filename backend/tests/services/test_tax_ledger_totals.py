"""The sales and purchase totals of the tax ledger, each net of its own notes (#1964)."""

from datetime import datetime

import pytest

from src.api.routes.ledgers import _build_tax_ledger_totals
from src.schemas.ledger import TaxLedgerEntry


def _entry(source: str, entry_type: str, taxable: float, *, cgst=0.0, sgst=0.0, igst=0.0) -> TaxLedgerEntry:
    # Sales and notes on purchases are debits; purchases and notes on sales are credits.
    on_debit = (source == "sales") == (entry_type == "invoice")
    amounts = {"taxable": taxable, "cgst": cgst, "sgst": sgst, "igst": igst, "total_tax": cgst + sgst + igst}
    return TaxLedgerEntry(
        entry_id=1, entry_type=entry_type, date=datetime(2026, 12, 1), voucher_type="", source_voucher_type=source,
        reference_number="X-1", ledger_name="Acme Stores", particulars="", gst_rate=5, taxable_amount=taxable,
        **{f"debit_{k}": v if on_debit else 0.0 for k, v in amounts.items()},
        **{f"credit_{k}": 0.0 if on_debit else v for k, v in amounts.items()},
    )


SALE = _entry("sales", "invoice", 5500, cgst=137.5, sgst=137.5)
SALE_NOTE = _entry("sales", "credit_note", 650, cgst=16.25, sgst=16.25)
PURCHASE = _entry("purchase", "invoice", 6720, igst=336)
PURCHASE_NOTE = _entry("purchase", "credit_note", 720, igst=36)


def _sides(entries):
    totals = _build_tax_ledger_totals(entries)
    return totals.sales_taxable, totals.sales_tax, totals.purchase_taxable, totals.purchase_tax


@pytest.mark.parametrize("entries,expected", [
    ([SALE, SALE_NOTE, PURCHASE], (4850, 242.5, 6720, 336)),
    ([SALE, SALE_NOTE, PURCHASE, PURCHASE_NOTE], (4850, 242.5, 6000, 300)),
    ([SALE], (5500, 275, 0, 0)),
    ([PURCHASE, PURCHASE_NOTE], (0, 0, 6000, 300)),
    ([SALE_NOTE], (-650, -32.5, 0, 0)),  # more notes than bills in the period
    ([], (0, 0, 0, 0)),
])
def test_each_side_is_net_of_its_own_notes(entries, expected):
    assert _sides(entries) == expected


def test_a_side_that_cancels_out_is_a_clean_zero():
    # 0.1 + 0.2 - 0.3 is not 0 in floats, and a tiny minus would print as a negative total.
    entries = [
        _entry("sales", "credit_note", 0.3),
        _entry("sales", "invoice", 0.1),
        _entry("sales", "invoice", 0.2),
    ]
    assert str(_sides(entries)[0]) == "0.0"


def test_the_signed_totals_are_unchanged():
    totals = _build_tax_ledger_totals([SALE, SALE_NOTE, PURCHASE])
    assert (totals.net_taxable, totals.net_total_tax, totals.net_gross) == (-1870, -93.5, -1963.5)
