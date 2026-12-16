"""Unit tests for the INR money formatter used by PDF templates.

Covers the float-precision rounding bug that could drop a rupee from totals
(see issue #791), and the Indian-grouping / negative-sign bug in the
invoice, purchase, quotation, credit note and receipt PDFs (see issue #819).
"""

from datetime import date, datetime

import pytest

from src.core.currency import format_balance_dr_cr
from src.schemas.ledger import DayBookEntry
from src.services.pdf_templates.builders import _fmt_currency
from src.services.pdf_templates.design_parts import money
from src.services.pdf_templates.ledger_template import _build_day_book_html, _fmt_inr
from src.api.routes.payments import _fmt_amt
from src.services.sales_report_pdf import _money as sales_report_money


def test_fmt_inr_rounds_float_just_below_whole_rupee():
    # 6490.999999999999 must not become ₹6,490.00
    assert _fmt_inr(6490.999999999999) == "₹6,491.00"


def test_fmt_inr_indian_grouping_with_carry():
    assert _fmt_inr(166506.99999999997) == "₹1,66,507.00"


def test_fmt_inr_negative_balance():
    assert _fmt_inr(-1234.56) == "-₹1,234.56"


def test_fmt_inr_tiny_negative_residue_does_not_show_minus_zero():
    # A float residue that rounds to zero must not print as -₹0.00
    assert _fmt_inr(-0.0000001) == "₹0.00"
    assert _fmt_inr(-0.004) == "₹0.00"
    assert _fmt_inr(-0.005) == "-₹0.01"  # ROUND_HALF_UP


def test_fmt_inr_zero_and_positive():
    assert _fmt_inr(0.0) == "₹0.00"
    assert _fmt_inr(1000) == "₹1,000.00"
    assert _fmt_inr(1234567.89) == "₹12,34,567.89"


def test_fmt_inr_non_inr_currency():
    assert _fmt_inr(1234.5, currency="AED") == "AED\u00a01,234.50"


# --- issue #819: invoice/purchase/quotation/credit-note PDFs used Western
# grouping and printed negatives as "₹-500.00" instead of "-₹500.00". ---


def test_fmt_currency_inr_uses_indian_grouping():
    assert _fmt_currency(1234567.5, "INR") == "₹12,34,567.50"


def test_fmt_currency_inr_negative_sign_in_front_of_symbol():
    assert _fmt_currency(-500, "INR") == "-₹500.00"


def test_fmt_currency_non_inr_keeps_western_grouping():
    assert _fmt_currency(1234567.5, "USD") == "$1,234,567.50"
    assert _fmt_currency(1234567.5, "EUR") == "€1,234,567.50"
    assert _fmt_currency(1234567.5, "GBP") == "£1,234,567.50"


def test_fmt_currency_non_inr_negative_sign_in_front_of_symbol():
    assert _fmt_currency(-500, "USD") == "-$500.00"


def test_fmt_amt_inr_uses_indian_grouping():
    assert _fmt_amt(1234567.5, "INR") == "₹12,34,567.50"


def test_fmt_amt_inr_negative_sign_in_front_of_symbol():
    assert _fmt_amt(-500, "INR") == "-₹500.00"


def test_fmt_amt_non_inr_keeps_western_grouping():
    assert _fmt_amt(1234567.5, "USD") == "$1,234,567.50"


# --- Currencies with no symbol of their own (AED is on the company page)
# must not borrow the dollar sign; they print the code first, as the
# app's screens do ("AED 1,234.50", with a no-break space). ---


def test_fmt_currency_aed_prints_code_not_dollar_sign():
    assert _fmt_currency(1234567.5, "AED") == "AED\u00a01,234,567.50"
    assert _fmt_currency(-500, "AED") == "-AED\u00a0500.00"
    assert "$" not in _fmt_currency(1234.5, "AED")


def test_fmt_amt_aed_prints_code_not_dollar_sign():
    assert _fmt_amt(1234567.5, "AED") == "AED\u00a01,234,567.50"
    assert _fmt_amt(-500, "AED") == "-AED\u00a0500.00"


def test_statement_balance_aed_prints_code_not_dollar_sign():
    assert format_balance_dr_cr(4200, "AED") == "AED\u00a04,200.00 Dr"
    assert format_balance_dr_cr(-2500, "AED") == "AED\u00a02,500.00 Cr"
    assert format_balance_dr_cr(0, "AED") == "AED\u00a00.00"


def test_fmt_currency_aed_rounding_residue_does_not_show_minus_zero():
    assert _fmt_currency(-0.0000001, "AED") == "AED\u00a00.00"


def test_sales_report_pdf_writes_amounts_like_the_other_documents():
    assert sales_report_money(1234.5, "USD") == "$1,234.50"
    assert sales_report_money(1234.5, "AED") == "AED\u00a01,234.50"
    assert sales_report_money(123456.5, "INR") == "₹1,23,456.50"


def test_money_without_symbol_strips_currency_code():
    assert money(1234.5, "AED", symbol=False) == "1,234.50"
    assert money(-1234.5, "AED", symbol=False) == "-1,234.50"
    assert money(1234.5, "USD", symbol=False) == "1,234.50"


# --- The Day Book PDF writes money like the invoices, the statement and the screen. ---


@pytest.mark.parametrize(
    ("currency", "debit", "credit", "net"),
    [
        ("INR", "₹1,23,456.50", "₹1,24,456.50", "-₹1,000.00"),
        ("USD", "$123,456.50", "$124,456.50", "-$1,000.00"),
        ("AED", "AED 123,456.50", "AED 124,456.50", "-AED 1,000.00"),
    ],
)
def test_day_book_pdf_writes_amounts_like_the_other_documents(currency, debit, credit, net):
    entry = {"entry_type": "invoice", "date": datetime(2026, 12, 16), "ledger_name": "Acme Stores", "particulars": "x"}
    html = _build_day_book_html(
        company=None,
        from_date=date(2026, 12, 1),
        to_date=date(2026, 12, 31),
        entries=[
            DayBookEntry(entry_id=1, voucher_type="Sales", debit=123456.5, credit=0, **entry),
            DayBookEntry(entry_id=2, voucher_type="Receipt", debit=0, credit=124456.5, **entry),
        ],
        total_debit=123456.5,
        total_credit=124456.5,
        currency=currency,
    )

    # Once in its own row, once in the summary.
    assert html.count(f">{debit}<") == 2
    assert html.count(f">{credit}<") == 2
    # In the summary and in the footer.
    assert html.count(f">{net}<") == 2
