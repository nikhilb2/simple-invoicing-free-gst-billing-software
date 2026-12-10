"""What the unit price and line discount print with GST-inclusive prices.

Regression (#1550): a tax-inclusive line with a line discount printed the
discounted price as the unit price, then showed the discount again beside it.
"""

from datetime import datetime
from decimal import Decimal

from src.models.invoice import Invoice, InvoiceItem
from src.services.document_totals import share_bill_discount
from src.services.gst_tax_service import assign_item_tax_split
from src.services.pdf_templates.builders import (
    _pdf_unit_price,
    _pdf_unit_price_including_tax,
    line_discount_label,
)
from src.services.pdf_templates.invoice_template import _build_invoice_html
from src.services.pdf_templates.thermal_template import thermal_invoice_doc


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


def make_invoice(item: InvoiceItem, *, tax_inclusive: bool) -> Invoice:
    return Invoice(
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


def render_invoice(item: InvoiceItem, *, tax_inclusive: bool) -> str:
    return _build_invoice_html(make_invoice(item, tax_inclusive=tax_inclusive), [])


class TestPdfUnitPrice:
    def test_tax_inclusive_returns_line_total_divided_by_quantity(self):
        item = make_item(
            unit_price="100.00",
            quantity="2",
            taxable_amount="200.00",
            tax_amount="36.00",
            line_total="236.00",
        )
        assert _pdf_unit_price(item, tax_inclusive=True) == 118.0

    def test_tax_inclusive_falls_back_to_unit_price_when_quantity_zero(self):
        item = make_item(
            unit_price="100.00",
            quantity="0",
            taxable_amount="0.00",
            tax_amount="0.00",
            line_total="0.00",
        )
        assert _pdf_unit_price(item, tax_inclusive=True) == 100.0

    def test_tax_exclusive_returns_stored_unit_price(self):
        item = make_item(
            unit_price="100.00",
            quantity="2",
            taxable_amount="200.00",
            tax_amount="36.00",
            line_total="236.00",
        )
        assert _pdf_unit_price(item, tax_inclusive=False) == 100.0

    def test_tax_exclusive_returns_stored_unit_price_regardless_of_quantity(self):
        item = make_item(
            unit_price="150.00",
            quantity="0.5",
            taxable_amount="75.00",
            tax_amount="13.50",
            line_total="88.50",
        )
        assert _pdf_unit_price(item, tax_inclusive=False) == 150.0

    def test_tax_exclusive_unit_price_zero(self):
        item = make_item(
            unit_price="0.00",
            quantity="1",
            taxable_amount="0.00",
            tax_amount="0.00",
            line_total="0.00",
        )
        assert _pdf_unit_price(item, tax_inclusive=False) == 0.0

    def test_tax_inclusive_with_fractional_quantity(self):
        item = make_item(
            unit_price="100.00",
            quantity="0.5",
            taxable_amount="50.00",
            tax_amount="9.00",
            line_total="59.00",
        )
        assert _pdf_unit_price(item, tax_inclusive=True) == 118.0

    def test_zero_gst_tax_inclusive_equals_unit_price(self):
        item = make_item(
            unit_price="100.00",
            gst_rate="0.00",
            taxable_amount="100.00",
            tax_amount="0.00",
            line_total="100.00",
        )
        assert _pdf_unit_price(item, tax_inclusive=True) == 100.0

    def test_tax_exclusive_and_tax_inclusive_differ_with_gst(self):
        item = make_item(
            unit_price="100.00",
            taxable_amount="100.00",
            tax_amount="18.00",
            line_total="118.00",
        )
        assert _pdf_unit_price(item, tax_inclusive=True) == 118.0
        assert _pdf_unit_price(item, tax_inclusive=False) == 100.0

    def test_discounted_inclusive_unit_price_is_not_the_discounted_line_total(self):
        item = make_item(
            taxable_amount="50.00",
            tax_amount="9.00",
            line_total="59.00",
            discount_type="percentage",
            discount_value="50.00",
        )
        assert _pdf_unit_price(item, tax_inclusive=True) == 118.0


class TestPdfUnitPriceIncludingTax:
    def test_returns_line_total_divided_by_quantity(self):
        item = make_item(
            unit_price="100.00",
            quantity="2",
            taxable_amount="200.00",
            tax_amount="36.00",
            line_total="236.00",
        )
        assert _pdf_unit_price_including_tax(item) == 118.0

    def test_falls_back_to_unit_price_when_quantity_zero(self):
        item = make_item(
            unit_price="100.00",
            quantity="0",
            taxable_amount="0.00",
            tax_amount="0.00",
            line_total="0.00",
        )
        assert _pdf_unit_price_including_tax(item) == 100.0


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


def test_percentage_that_rounds_to_no_money_prints_no_discount():
    item = make_item(
        unit_price="2.77",
        gst_rate="28.00",
        taxable_amount="2.16",
        tax_amount="0.61",
        line_total="2.77",
        discount_type="percentage",
        discount_value="0.01",
    )
    assert line_discount_label(item, "INR", tax_inclusive=True) == ""

    html = render_invoice(item, tax_inclusive=True)
    assert "Disc:" not in html


def test_inclusive_gross_discount_agrees_with_the_printed_amount():
    item = make_item(
        quantity="3",
        gst_rate="12.00",
        taxable_amount="158.03",
        tax_amount="18.96",
        line_total="176.99",
        discount_type="percentage",
        discount_value="50.00",
    )
    assert line_discount_label(item, "INR", tax_inclusive=True) == "Disc: 50% (-₹177.01)"

    html = render_invoice(item, tax_inclusive=True)
    assert "₹118.00" in html
    assert "₹176.99</td>" in html


def test_intrastate_inclusive_discount_uses_the_kept_line_total():
    item = make_item(
        unit_price="100.00",
        quantity="3",
        gst_rate="18.00",
        taxable_amount="228.82",
        tax_amount="41.19",
        line_total="270.01",
        discount_type="percentage",
        discount_value="10.00",
    )
    assign_item_tax_split([item], interstate_supply=False, tax_inclusive=True)

    # The split moves the stored taxable value by a paisa to keep CGST = SGST.
    assert item.taxable_amount == 228.83
    assert line_discount_label(item, "INR", tax_inclusive=True) == "Disc: 10% (-₹29.99)"

    html = render_invoice(item, tax_inclusive=True)
    assert "₹100.00" in html
    assert "₹270.01</td>" in html


def test_intrastate_inclusive_discount_with_a_before_gst_bill_discount():
    item = make_item(
        unit_price="100.00",
        quantity="3",
        gst_rate="18.00",
        taxable_amount="228.82",
        tax_amount="41.19",
        line_total="270.01",
        discount_type="percentage",
        discount_value="10.00",
    )
    assign_item_tax_split([item], interstate_supply=False, tax_inclusive=True)
    share_bill_discount([item], "percentage", 10, interstate_supply=False)

    assert item.bill_discount_amount == 22.88
    assert line_discount_label(item, "INR", tax_inclusive=True) == "Disc: 10% (-₹29.99)"

    html = render_invoice(item, tax_inclusive=True)
    assert "₹100.00" in html
    assert "₹243.03</td>" in html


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


def test_thermal_before_gst_discount_is_not_grossed_up():
    item = make_item(
        taxable_amount="45.00",
        tax_amount="8.10",
        line_total="53.10",
        discount_type="percentage",
        discount_value="50.00",
    )
    item.bill_discount_amount = Decimal("5.00")
    invoice = make_invoice(item, tax_inclusive=True)
    invoice.discount_mode = "before_tax"

    doc = thermal_invoice_doc(invoice, [])

    assert "Disc: 50% (-₹50.00)" in doc.items[0].sub_lines
    assert doc.items[0].price == 100.0
    assert doc.items[0].amount == 50.0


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
