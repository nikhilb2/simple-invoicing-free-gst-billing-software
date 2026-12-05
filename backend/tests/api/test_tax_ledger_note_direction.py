"""A purchase-side note is a debit note, and the tax ledger shows its direction."""

import csv
import sys
import types
from datetime import date, datetime
from io import StringIO
from types import SimpleNamespace


def _allow_missing_weasyprint() -> None:
    try:
        import weasyprint  # noqa: F401
    except (ImportError, OSError):
        for name in [key for key in sys.modules if key == "weasyprint" or key.startswith("weasyprint.")]:
            del sys.modules[name]
        weasyprint = types.ModuleType("weasyprint")
        weasyprint.__path__ = []
        urls = types.ModuleType("weasyprint.urls")
        urls.default_url_fetcher = lambda *args, **kwargs: None
        weasyprint.urls = urls
        sys.modules["weasyprint"] = weasyprint
        sys.modules["weasyprint.urls"] = urls


_allow_missing_weasyprint()

from src.api.routes.ledgers import (
    _build_full_tax_ledger,
    _build_tax_ledger_pdf_html,
    _tax_ledger_csv,
    get_tax_ledger,
)
from tests.api.test_tax_ledger import _add_credit_note_item, _add_invoice_with_item, _seed_basics

pytest_plugins = ["tests.api.test_tax_ledger"]


def test_purchase_note_is_a_debit_note_and_exports_show_direction(db_session):
    user, ledger = _seed_basics(db_session)
    sales = _add_invoice_with_item(
        db_session, ledger, user,
        voucher_type="sales", invoice_number="S-001", when=datetime(2026, 1, 10, 9, 0, 0),
        gst_rate=18, taxable_amount=100, cgst_amount=9, sgst_amount=9, igst_amount=0,
    )
    purchase = _add_invoice_with_item(
        db_session, ledger, user,
        voucher_type="purchase", invoice_number="P-001", when=datetime(2026, 1, 11, 9, 0, 0),
        gst_rate=18, taxable_amount=200, cgst_amount=0, sgst_amount=0, igst_amount=36,
    )
    _add_credit_note_item(
        db_session, user, ledger, sales,
        number="CN-S-001", when=datetime(2026, 1, 12, 9, 0, 0),
        gst_rate=18, taxable_amount=50, cgst_amount=4.5, sgst_amount=4.5, igst_amount=0,
    )
    _add_credit_note_item(
        db_session, user, ledger, purchase,
        number="DN-P-001", when=datetime(2026, 1, 13, 9, 0, 0),
        gst_rate=18, taxable_amount=100, cgst_amount=0, sgst_amount=0, igst_amount=18,
    )
    db_session.commit()

    period = dict(from_date=date(2026, 1, 1), to_date=date(2026, 1, 31), voucher_type=None, gst_rate=None)
    listed = get_tax_ledger(**period, db=db_session, _=user)
    exported = _build_full_tax_ledger(db_session, period["from_date"], period["to_date"], None, None, None)

    for result in (listed, exported):
        by_number = {entry.reference_number: entry for entry in result.entries}
        assert by_number["CN-S-001"].voucher_type == "Credit Note"
        assert by_number["DN-P-001"].voucher_type == "Debit Note"
        assert by_number["DN-P-001"].particulars == "Debit Note against Purchase Invoice"
        assert by_number["S-001"].voucher_type == "Sales"
        assert by_number["P-001"].voucher_type == "Purchase"

    html = _build_tax_ledger_pdf_html(
        company=SimpleNamespace(name="Respawn Pvt Ltd"),
        from_date=period["from_date"],
        to_date=period["to_date"],
        entries=exported.entries,
        totals=exported.totals,
        liability=exported.liability,
        currency="INR",
    )
    assert "<th>Type</th>" in html
    assert "<th>Direction</th>" in html
    assert ">Debit Note<" in html
    assert ">Credit Note<" in html

    rows = list(csv.reader(StringIO(_tax_ledger_csv(exported.entries))))
    assert rows[0][:11] == [
        "Date", "Voucher Number", "Voucher Type", "Party Name", "GSTIN",
        "Taxable Value", "CGST", "SGST", "IGST", "CESS", "Total Amount",
    ]
    assert rows[0][-1] == "Direction"
    by_csv = {row[1]: row for row in rows[1:]}
    assert by_csv["CN-S-001"][2] == "Credit Note"
    assert by_csv["CN-S-001"][-1] == "Credit"
    assert by_csv["DN-P-001"][2] == "Debit Note"
    assert by_csv["DN-P-001"][-1] == "Debit"
    assert by_csv["S-001"][-1] == "Debit"
    assert by_csv["P-001"][-1] == "Credit"
