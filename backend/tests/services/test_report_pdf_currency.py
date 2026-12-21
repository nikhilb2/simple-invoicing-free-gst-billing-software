"""Regression tests for currency & Indian lakh/crore grouping in Tax Ledger and GSTR-1 PDFs."""

import sys
import types
from datetime import date, datetime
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
    _build_gstr1_pdf_html,
    _build_tax_ledger_pdf_html,
    _build_tax_ledger_totals,
)
from src.schemas.ledger import TaxLedgerEntry, TaxLiability


def _tax_entry(taxable: float, cgst: float = 0.0, sgst: float = 0.0, igst: float = 0.0) -> TaxLedgerEntry:
    return TaxLedgerEntry(
        entry_id=1,
        entry_type="invoice",
        date=datetime(2026, 4, 1),
        voucher_type="Sales",
        source_voucher_type="sales",
        reference_number="INV-100",
        ledger_name="Acme Stores",
        particulars="goods",
        gst_rate=18,
        taxable_amount=taxable,
        debit_cgst=cgst,
        debit_sgst=sgst,
        debit_igst=igst,
        debit_total_tax=cgst + sgst + igst,
        credit_cgst=0,
        credit_sgst=0,
        credit_igst=0,
        credit_total_tax=0,
    )


def test_tax_ledger_pdf_uses_indian_grouping_and_leading_minus_for_inr():
    entries = [
        _tax_entry(300000.0, cgst=27000.0, sgst=27000.0),
        _tax_entry(-650.0, cgst=0.0, sgst=0.0),
    ]
    for paper in ("a4", "a5"):
        html = _build_tax_ledger_pdf_html(
            company=SimpleNamespace(name="Respawn Pvt Ltd"),
            from_date=date(2026, 4, 1),
            to_date=date(2026, 4, 30),
            entries=entries,
            totals=_build_tax_ledger_totals(entries),
            liability=TaxLiability(output_tax=54000.0, payable=54000.0),
            currency="INR",
            paper=paper,
        )
        assert "₹3,00,000.00" in html
        assert "₹300,000.00" not in html
        assert "-₹650.00" in html
        assert "₹-650.00" not in html


def test_tax_ledger_pdf_uses_company_currency_without_rupee_for_aed():
    entries = [_tax_entry(1250.0, igst=62.5)]
    html = _build_tax_ledger_pdf_html(
        company=SimpleNamespace(name="Desert Trading LLC"),
        from_date=date(2026, 4, 1),
        to_date=date(2026, 4, 30),
        entries=entries,
        totals=_build_tax_ledger_totals(entries),
        liability=TaxLiability(output_tax=62.5, payable=62.5),
        currency="AED",
    )
    assert "AED 1,250.00" in html
    assert "₹" not in html


def test_gstr1_pdf_uses_indian_grouping_for_large_inr_amounts():
    big_invoice = SimpleNamespace(
        taxable_amount=300000.0,
        cgst_amount=27000.0,
        sgst_amount=27000.0,
        igst_amount=0.0,
    )
    small_invoice = SimpleNamespace(
        taxable_amount=1250.0,
        cgst_amount=112.5,
        sgst_amount=112.5,
        igst_amount=0.0,
    )
    for paper in ("a4", "a5"):
        html = _build_gstr1_pdf_html(
            company=SimpleNamespace(name="Respawn Pvt Ltd"),
            from_date=date(2026, 4, 1),
            to_date=date(2026, 4, 30),
            b2b_invoices=[big_invoice],
            b2cl_invoices=[],
            b2cs_invoices=[small_invoice],
            nil_rated_count=0,
            nil_rated_value=0.0,
            credit_notes=[],
            currency="INR",
            paper=paper,
        )
        assert "₹3,00,000.00" in html
        assert "₹300,000.00" not in html
        assert "₹1,250.00" in html
