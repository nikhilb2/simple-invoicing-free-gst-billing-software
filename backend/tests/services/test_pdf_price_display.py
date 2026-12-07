"""What the unit price and line discount print with GST-inclusive prices.

Regression (#1550): a tax-inclusive line with a line discount printed the
discounted price as the unit price, then showed the discount again beside it.
"""

from datetime import datetime
from decimal import Decimal

from src.models.invoice import Invoice, InvoiceItem
from src.services.pdf_templates.builders import _pdf_unit_price, line_discount_label
from src.services.pdf_templates.invoice_template import _build_invoice_html


def make_item(
    *,
    unit_price="118.00",
    quantity="1",
    gst_rate="18.00",
    taxable_amount,
    tax_amount,
    line_total,
    discount_type=None,
    discount_value=None,
) -> InvoiceItem:
    tax = Decimal(tax_amount)
    return InvoiceItem(
        product_id=1,
        quantity=Decimal(quantity),
        unit_price=Decimal(unit_price),
        gst_rate=Decimal(gst_rate),
        taxable_amount=Decimal(taxable_amount),
        tax_amount=tax,
        cgst_amount=tax / 2,
        sgst_amount=tax / 2,
        igst_amount=Decimal("0"),
        line_total=Decimal(line_total),
        discount_type=discount_type,
        discount_value=Decimal(discount_value) if discount_value is not None else None,
    )


def render_invoice(item: InvoiceItem, *, tax_inclusive: bool) -> str:
    invoice = Invoice(
        id=1,
        invoice_number="INV-TEST-1",
        voucher_type="sales",
        company_currency_code="INR",
        company_gst="29AAAAA0000A1Z5",
        ledger_gst="29BBBBB0000B1Z4",
        invoice_date=datetime(2026, 12, 7),
        tax_inclusive=tax_inclusive,
        apply_round_off=False,
        round_off_amount=Decimal("0"),
        taxable_amount=item.taxable_amount,
        total_tax_amount=item.tax_amount,
        cgst_amount=item.cgst_amount,
        sgst_amount=item.sgst_amount,
        igst_amount=Decimal("0"),
        total_amount=item.line_total,
        items=[item],
    )
    return _build_invoice_html(invoice, [])


def test_unit_price_is_the_typed_price_in_both_modes():
    item = make_item(taxable_amount="100.00", tax_amount="18.00", line_total="118.00")
    assert _pdf_unit_price(item, tax_inclusive=True) == 118.0
    assert _pdf_unit_price(item, tax_inclusive=False) == 118.0


def test_discounted_inclusive_unit_price_is_not_the_discounted_line_total():
    item = make_item(
        taxable_amount="50.00",
        tax_amount="9.00",
        line_total="59.00",
        discount_type="percentage",
        discount_value="50.00",
    )
    assert _pdf_unit_price(item, tax_inclusive=True) == 118.0


def test_inclusive_percentage_discount_prints_the_with_tax_amount():
    item = make_item(
        taxable_amount="50.00",
        tax_amount="9.00",
        line_total="59.00",
        discount_type="percentage",
        discount_value="50.00",
    )
    assert line_discount_label(item, "INR", tax_inclusive=True) == "Disc: 50% (-₹59.00)"


def test_inclusive_flat_discount_is_grossed_up():
    item = make_item(
        taxable_amount="70.00",
        tax_amount="12.60",
        line_total="82.60",
        discount_type="net",
        discount_value="30.00",
    )
    assert line_discount_label(item, "INR", tax_inclusive=True) == "Disc: ₹35.40 off"


def test_exclusive_line_keeps_the_before_tax_discount():
    item = make_item(
        unit_price="100.00",
        taxable_amount="50.00",
        tax_amount="9.00",
        line_total="59.00",
        discount_type="percentage",
        discount_value="50.00",
    )
    assert line_discount_label(item, "INR", tax_inclusive=False) == "Disc: 50% (-₹50.00)"


def test_pdf_prints_inclusive_unit_price_before_a_percentage_discount():
    item = make_item(
        taxable_amount="50.00",
        tax_amount="9.00",
        line_total="59.00",
        discount_type="percentage",
        discount_value="50.00",
    )
    html = render_invoice(item, tax_inclusive=True)
    assert "Disc: 50% (-₹59.00)" in html
    assert "₹118.00" in html
    assert "₹59.00</td>" in html


def test_pdf_prints_inclusive_unit_price_before_a_flat_discount():
    item = make_item(
        taxable_amount="70.00",
        tax_amount="12.60",
        line_total="82.60",
        discount_type="net",
        discount_value="30.00",
    )
    html = render_invoice(item, tax_inclusive=True)
    assert "Disc: ₹35.40 off" in html
    assert "₹118.00" in html
    assert "₹82.60</td>" in html


def test_pdf_prints_inclusive_unit_price_for_a_multi_quantity_line():
    item = make_item(
        quantity="3",
        taxable_amount="150.00",
        tax_amount="27.00",
        line_total="177.00",
        discount_type="percentage",
        discount_value="50.00",
    )
    html = render_invoice(item, tax_inclusive=True)
    assert "Disc: 50% (-₹177.00)" in html
    assert "₹118.00" in html
    assert "₹177.00</td>" in html
