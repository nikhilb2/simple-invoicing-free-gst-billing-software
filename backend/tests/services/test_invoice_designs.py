"""The Modern and Classic A4 sales invoice designs (#1307).

Builders (HSN/SAC summary, tax split, serials, state lines, copy labels), the
choice of template, and the printed layout read back from WeasyPrint: nothing
runs off the page, no number cell wraps or spills out of its column, an 8-digit
HSN and an IMEI never break, and every number sits on its item-name line.
"""

from __future__ import annotations

import re
from datetime import datetime
from decimal import Decimal

import pytest
import weasyprint

from src.models.company import CompanyProfile
from src.models.delivery_challan import DeliveryChallan
from src.models.invoice import Invoice, InvoiceItem
from src.models.product import Product
from src.services import pdf_paper
from src.services.invoice_design_sample import build_sample_invoice
from src.services.pdf_templates import _build_invoice_html, _build_multi_copy_invoice_html
from src.services.pdf_templates.design_parts import (
    RULE48_COPY_LABELS,
    build_hsn_summary,
    item_sub_lines_html,
    rule48_copy_label,
    serials_by_line,
)
from src.services.pdf_templates.invoice_classic import CLASSIC_COLUMNS_INTER, CLASSIC_COLUMNS_INTRA
from src.services.pdf_templates.invoice_design import (
    INVOICE_ACCENTS,
    InvoiceDesign,
    design_for,
    resolve_design,
)
from src.services.pdf_templates.invoice_modern import (
    MODERN_COLUMNS_INTER,
    MODERN_COLUMNS_INTRA,
    MODERN_HSN_COLUMNS_INTER,
    MODERN_HSN_COLUMNS_INTRA,
)
from tests.services.test_pdf_paper import LOGO, _accounts, _overflows, _products, _walk, make_invoice

MODERN = InvoiceDesign("modern", "blue", "left")
CLASSIC = InvoiceDesign("classic", "blue", "left")
D = Decimal


def _item(product_id=1, hsn="1006", rate="5", taxable="100.00", cgst=None, sgst=None, igst="0", tax=None, **kw):
    taxable = D(taxable)
    if tax is None:
        tax = (taxable * D(rate) / 100).quantize(D("0.01"))
    if cgst is None:
        cgst = tax / 2
    if sgst is None:
        sgst = tax - D(cgst)
    return InvoiceItem(
        product_id=product_id, hsn_sac=hsn, quantity=D("1"), unit_price=taxable, gst_rate=D(rate),
        taxable_amount=taxable, tax_amount=D(tax), cgst_amount=D(cgst), sgst_amount=D(sgst), igst_amount=D(igst),
        line_total=taxable + D(tax), **kw,
    )


# ---------------------------------------------------------------------------
# Design settings
# ---------------------------------------------------------------------------

def test_the_six_accents_are_nainas_colours():
    assert INVOICE_ACCENTS == {
        "blue": ("#1a56db", "#eff6ff", "#afc4f2"),
        "maroon": ("#9f1239", "#fff1f2", "#ddacba"),
        "green": ("#15803d", "#f0fdf4", "#add3bb"),
        "orange": ("#c2410c", "#fff7ed", "#eabcaa"),
        "purple": ("#6d28d9", "#f5f3ff", "#ccb4f2"),
        "black": ("#111827", "#f3f4f6", "#acaeb3"),
    }


def test_missing_or_unknown_values_fall_back_to_the_defaults():
    assert design_for(None) == InvoiceDesign("standard", "blue", "left")
    assert design_for(CompanyProfile(name="x", address="")) == InvoiceDesign("standard", "blue", "left")
    assert resolve_design("minimal", "pink", "right") == InvoiceDesign("standard", "blue", "left")
    assert resolve_design("classic", "maroon", "centre") == InvoiceDesign("classic", "maroon", "centre")


@pytest.mark.parametrize("columns", [MODERN_COLUMNS_INTRA, MODERN_COLUMNS_INTER, MODERN_HSN_COLUMNS_INTRA,
                                     MODERN_HSN_COLUMNS_INTER, CLASSIC_COLUMNS_INTRA, CLASSIC_COLUMNS_INTER])
def test_column_widths_add_up_to_the_page(columns):
    assert abs(sum(columns) - 100) < 0.01


def test_classic_widths_are_nainas_table():
    assert CLASSIC_COLUMNS_INTRA == [4, 27, 8, 6, 10, 9, 5, 11, 10, 10]
    assert CLASSIC_COLUMNS_INTER == [4, 31, 8, 6, 10, 10, 5, 13, 13]


# ---------------------------------------------------------------------------
# Template choice: existing invoices keep their exact PDF
# ---------------------------------------------------------------------------

def test_standard_and_no_design_print_exactly_todays_invoice():
    invoice = make_invoice(3)
    today = _build_invoice_html(invoice, _products(), _accounts())
    assert _build_invoice_html(invoice, _products(), _accounts(), design=None) == today
    assert _build_invoice_html(invoice, _products(), _accounts(), design=InvoiceDesign("standard", "maroon", "centre")) == today
    assert "invoice-sheet--modern" not in today and "invoice-sheet--classic" not in today


@pytest.mark.parametrize("design", [MODERN, CLASSIC])
def test_a5_and_purchase_bills_keep_todays_layout(design):
    invoice = make_invoice(3)
    assert _build_invoice_html(invoice, _products(), _accounts(), paper="a5", design=design) == _build_invoice_html(
        invoice, _products(), _accounts(), paper="a5"
    )
    purchase = make_invoice(3, voucher_type="purchase")
    assert _build_invoice_html(purchase, _products(), [], design=design) == _build_invoice_html(purchase, _products(), [])


@pytest.mark.parametrize("design,marker", [(MODERN, "invoice-sheet--modern"), (CLASSIC, "invoice-sheet--classic")])
def test_an_a4_sales_invoice_prints_in_the_chosen_design(design, marker):
    html = _build_invoice_html(make_invoice(3), _products(), _accounts(), design=design)
    assert marker in html


# ---------------------------------------------------------------------------
# Tax split and the HSN/SAC-wise summary
# ---------------------------------------------------------------------------

def test_hsn_summary_merges_same_hsn_and_rate_and_keeps_order():
    products = {1: Product(id=1, name="a", hsn_sac="8517"), 2: Product(id=2, name="b", hsn_sac="3402")}
    items = [
        _item(1, hsn="8517", rate="18", taxable="19998.00"),
        _item(2, hsn="1006", rate="5", taxable="4500.00"),
        _item(2, hsn="1006", rate="5", taxable="3100.00"),
        _item(2, hsn="1006", rate="12", taxable="1000.00"),  # same HSN, another rate: its own row
        _item(2, hsn=None, rate="18", taxable="660.00"),  # falls back to the product's HSN
        _item(9, hsn=None, rate="18", taxable="50.00"),  # no HSN anywhere: N/A
    ]
    summary = build_hsn_summary(items, products, interstate_supply=False)
    assert [(r.hsn, r.gst_rate, r.taxable) for r in summary.rows] == [
        ("8517", D("18"), D("19998.00")),
        ("1006", D("5"), D("7600.00")),
        ("1006", D("12"), D("1000.00")),
        ("3402", D("18"), D("660.00")),
        ("N/A", D("18"), D("50.00")),
    ]
    rice = summary.rows[1]
    assert (rice.half_rate, rice.cgst, rice.sgst, rice.tax) == (D("2.5"), D("190.00"), D("190.00"), D("380.00"))
    total = summary.total
    assert total.taxable == sum(i.taxable_amount for i in items)
    assert total.tax == sum(i.tax_amount for i in items)
    assert total.cgst == sum(r.cgst for r in summary.rows)


def test_hsn_summary_on_an_interstate_bill_is_igst():
    items = [_item(1, rate="18", taxable="1000.00", cgst="0", sgst="0", igst="180.00", tax="180.00")]
    (row,) = build_hsn_summary(items, {}, interstate_supply=True).rows
    assert (row.igst_rate, row.igst, row.cgst, row.sgst, row.tax) == (D("18"), D("180.00"), 0, 0, D("180.00"))


def test_old_lines_with_only_a_tax_amount_are_split():
    # Lines saved before the split columns existed: CGST + SGST halves, or all IGST.
    old = _item(1, rate="18", taxable="100.00", cgst="0", sgst="0", tax="18.01")
    (row,) = build_hsn_summary([old], {}, interstate_supply=False).rows
    assert (row.cgst, row.sgst, row.half_rate) == (D("9.01"), D("9.00"), D("9"))
    (row,) = build_hsn_summary([old], {}, interstate_supply=True).rows
    assert (row.igst, row.igst_rate) == (D("18.01"), D("18"))


def test_a_zero_rated_line_shows_zero_rates():
    (row,) = build_hsn_summary([_item(1, rate="0", taxable="100.00", tax="0", cgst="0", sgst="0")], {}, False).rows
    assert (row.half_rate, row.tax) == (0, 0)


# ---------------------------------------------------------------------------
# Item rows: description, IMEI/SN, serials once
# ---------------------------------------------------------------------------

def test_serials_print_once_on_the_products_first_line():
    items = [_item(1), _item(2), _item(1)]
    assert serials_by_line(items, {1: ["A1", "A2"], 2: ["B1"]}) == [["A1", "A2"], ["B1"], []]
    assert serials_by_line(items, None) == [[], [], []]


def test_item_sub_lines_are_description_then_imei_numbers_each_unbreakable():
    item = _item(1, description='Colour: Black <b>"1 yr"</b>')
    html = item_sub_lines_html(item, Product(id=1, name="p", sku="SKU-9"), ["861234567890123", "8612<x>"], "INR",
                               tax_inclusive=False, show_sku=True)
    assert html.index("SKU: SKU-9") < html.index("Colour") < html.index("IMEI/SN:")
    assert "&lt;b&gt;&quot;1 yr&quot;&lt;/b&gt;" in html
    assert 'IMEI/SN: <span class="sn">861234567890123</span>, <span class="sn">8612&lt;x&gt;</span>' in html
    assert "SKU" not in item_sub_lines_html(item, Product(id=1, name="p", sku="SKU-9"), [], "INR",
                                             tax_inclusive=False, show_sku=False)


# ---------------------------------------------------------------------------
# Copy labels, fixed lines, states
# ---------------------------------------------------------------------------

def test_rule48_copy_labels():
    assert [rule48_copy_label(n) for n in (1, 2, 3, 4)] == [*RULE48_COPY_LABELS, "4th Copy"]
    assert RULE48_COPY_LABELS == ("Original for recipient", "Duplicate for transporter", "Triplicate for supplier")


@pytest.mark.parametrize("design", [MODERN, CLASSIC])
def test_new_designs_use_rule48_labels_and_today_keeps_its_own(design):
    invoice = make_invoice(2)
    html = _build_multi_copy_invoice_html(invoice, _products(), [], 3, design=design)
    for label in RULE48_COPY_LABELS:
        assert label in html
    today = _build_multi_copy_invoice_html(invoice, _products(), [], 3)
    assert "Original for recipient" not in today
    assert all(f">{label}<" in today for label in ("Original", "Duplicate", "Triplicate"))


@pytest.mark.parametrize("design", [MODERN, CLASSIC])
def test_reverse_charge_is_a_fixed_no(design):
    html = _build_invoice_html(make_invoice(2), _products(), [], design=design)
    assert re.search(r"Reverse [Cc]harge</(p|span)>\s*<(div|span) class=\"v\">No<", html)


@pytest.mark.parametrize("design,seller,buyer", [
    (MODERN, "State: Karnataka (29)", "State: Karnataka (29)"),
    (CLASSIC, "State Name : Karnataka, Code : 29", "State Name : Karnataka, Code : 29"),
])
def test_state_lines_for_seller_and_buyer(design, seller, buyer):
    invoice = make_invoice(2)
    assert _build_invoice_html(invoice, _products(), [], design=design).count(seller) == 2
    # A walk-in customer with no GSTIN gets no empty "State" line; the seller keeps theirs.
    invoice.ledger_gst = None
    assert _build_invoice_html(invoice, _products(), [], design=design).count(seller) == 1


def test_classic_has_no_accent_colour():
    for accent in INVOICE_ACCENTS:
        html = _build_invoice_html(make_invoice(2), _products(), [], design=InvoiceDesign("classic", accent, "left"))
        for colour in INVOICE_ACCENTS[accent]:
            assert colour not in html


@pytest.mark.parametrize("accent", sorted(INVOICE_ACCENTS))
def test_modern_prints_the_accent_without_color_mix(accent):
    html = _build_invoice_html(make_invoice(2), _products(), [], design=InvoiceDesign("modern", accent, "left"))
    for colour in INVOICE_ACCENTS[accent]:
        assert colour in html
    assert "color-mix" not in html and "var(--" not in html


@pytest.mark.parametrize("design", [MODERN, CLASSIC])
def test_logo_position_and_no_logo(design):
    invoice = make_invoice(2)
    left = _build_invoice_html(invoice, _products(), [], design=design)
    centre = _build_invoice_html(invoice, _products(), [], design=InvoiceDesign(design.name, "blue", "centre"))
    assert "invoice-sheet--logo-left" in left and "invoice-sheet--logo-centre" in centre
    assert left.count("Company logo") == centre.count("Company logo") == 1
    invoice.company_logo_data = None
    # No logo: nothing is drawn, not an initials tile.
    assert "<img" not in _build_invoice_html(invoice, _products(), [], design=design)


def test_classic_shows_the_challan_only_when_made_from_one():
    invoice = make_invoice(2)
    assert "Delivery Note / Challan No." not in _build_invoice_html(invoice, _products(), [], design=CLASSIC)
    invoice.source_challan = DeliveryChallan(challan_number="DC-2026-031", challan_date=datetime(2026, 12, 1))
    html = _build_invoice_html(invoice, _products(), [], design=CLASSIC)
    assert "Delivery Note / Challan No." in html and "DC-2026-031 dt 01 Dec 2026" in html
    assert "Buyer's Order" not in html


def test_classic_per_line_tax_columns_intrastate():
    invoice, products, serials = _sample()
    html = _build_invoice_html(invoice, products, [], serials=serials, design=CLASSIC)
    assert "<th>Taxable Value</th><th>CGST Amount</th><th>SGST Amount</th>" in html
    assert "IGST Amount" not in html
    # The phone line: 19,998.00 taxable, 1,799.82 CGST and SGST on the same row.
    assert re.search(r"<b>19,998.00</b></td><td class=\"r\">1,799.82</td><td class=\"r\">1,799.82</td></tr>", html)
    # Total row: taxable, CGST, SGST sums in their own columns; no separate Output rows.
    assert re.search(r"Total</td>(<td></td>){5}<td class=\"r\"><b>33,052.00</b></td><td class=\"r\"><b>2,480.68</b></td>"
                     r"<td class=\"r\"><b>2,480.68</b></td>", html)
    assert "(Output)" not in html
    assert "Total (incl. GST)" in html and 'colspan="3">₹38,013.00' in html


def test_classic_per_line_tax_columns_interstate():
    invoice, products, serials = _sample(interstate=True)
    html = _build_invoice_html(invoice, products, [], serials=serials, design=CLASSIC)
    assert "<th>Taxable Value</th><th>IGST Amount</th></tr>" in html
    assert "CGST Amount" not in html
    assert re.search(r"<b>19,998.00</b></td><td class=\"r\">3,599.64</td></tr>", html)
    assert 'colspan="2">₹38,013.00' in html


def test_modern_has_the_hsn_summary_and_totals_card():
    invoice, products, serials = _sample()
    html = _build_invoice_html(invoice, products, [], serials=serials, design=MODERN)
    assert "HSN/SAC-wise tax summary" in html
    assert "Tax breakup" not in html
    # Two rice lines on HSN 1006 @ 5% merge into one row.
    assert html.count("<td>1006</td>") == 1
    assert "Totals" in html and "Total due" in html and "Authorised Signatory" in html


# ---------------------------------------------------------------------------
# Sample bill
# ---------------------------------------------------------------------------

def test_the_sample_bill_is_fake_and_in_the_companys_state():
    company = CompanyProfile(id=1, name="Shop", address="Road", gst="29AAABB1234C1Z5", currency_code="INR")
    company.terms = []
    invoice, products, serials = build_sample_invoice(company)
    assert invoice.invoice_number == "SAMPLE-001"
    assert invoice.ledger_name == "Sample Customer"
    assert invoice.ledger_gst == "29ABCDE1234F1Z5"
    assert invoice.place_of_supply == "29"
    assert (str(invoice.taxable_amount), str(invoice.total_tax_amount), str(invoice.total_amount)) == (
        "33052.00", "4961.36", "38013",
    )
    assert invoice.company_name == "Shop"
    assert sorted(serials) == [1, 2]


# ---------------------------------------------------------------------------
# Layout, read back from WeasyPrint
# ---------------------------------------------------------------------------

def _sample(interstate=False, imeis=2, crore=False):
    company = CompanyProfile(id=1, name="Sharma Mobiles & General Store", address="Shop 12, Karol Bagh Market",
                             gst="07ABCDE1234F1Z2", phone_number="98100 00000", currency_code="INR",
                             logo_data=LOGO, logo_mime_type="image/png")
    company.terms = []
    invoice, products, serials = build_sample_invoice(company)
    if imeis != 2:
        serials[1] = [f"86123456789{k:04d}" for k in range(imeis)]
    if crore:
        item = invoice.items[0]
        item.quantity = D("1200")
        item.taxable_amount = D("11998800.00")
        item.cgst_amount = item.sgst_amount = D("1079892.00")
        item.tax_amount = D("2159784.00")
        item.line_total = D("14158584.00")
        item.hsn_sac = "85171300"
    if interstate:
        invoice.ledger_gst = "27ABCDE1234F1Z0"
        invoice.place_of_supply = "27"
        for item in invoice.items:
            item.igst_amount = item.cgst_amount + item.sgst_amount
            item.cgst_amount = item.sgst_amount = D("0")
        invoice.igst_amount = invoice.cgst_amount + invoice.sgst_amount
        invoice.cgst_amount = invoice.sgst_amount = D("0")
    return invoice, products, serials


def _layout(design, **kw):
    invoice, products, serials = _sample(**kw)
    html = _build_invoice_html(invoice, products, _accounts(), serials=serials, design=design)
    return weasyprint.HTML(string=html, url_fetcher=pdf_paper.safe_url_fetcher).render(), serials


def _class(box) -> str:
    element = getattr(box, "element", None)
    return (element.get("class") or "") if element is not None else ""


def _item_rows(document):
    for page in document.pages:
        for box in _walk(page._page_box):
            if type(box).__name__ == "TableRowBox" and "li" in _class(box).split():
                yield [c for c in box.children if type(c).__name__ == "TableCellBox"]


def _lines(cell):
    """The cell's line boxes, top to bottom."""
    return sorted((b for b in _walk(cell) if type(b).__name__ == "LineBox"), key=lambda b: b.position_y)


def _line_text(line) -> str:
    return "".join(b.text for b in sorted(_walk(line), key=lambda b: b.position_x) if getattr(b, "text", None))


CASES = [
    pytest.param(MODERN, {}, id="modern"),
    pytest.param(MODERN, {"interstate": True}, id="modern-igst"),
    pytest.param(MODERN, {"crore": True}, id="modern-crore"),
    pytest.param(MODERN, {"imeis": 12}, id="modern-12-imei"),
    pytest.param(InvoiceDesign("modern", "maroon", "centre"), {}, id="modern-centre"),
    pytest.param(CLASSIC, {}, id="classic"),
    pytest.param(CLASSIC, {"interstate": True}, id="classic-igst"),
    pytest.param(CLASSIC, {"crore": True}, id="classic-crore"),
    pytest.param(CLASSIC, {"crore": True, "interstate": True}, id="classic-igst-crore"),
    pytest.param(InvoiceDesign("classic", "blue", "centre"), {"imeis": 12}, id="classic-centre-12-imei"),
]


@pytest.mark.parametrize("design,kw", CASES)
def test_nothing_runs_off_the_page(design, kw):
    document, _ = _layout(design, **kw)
    assert _overflows(document) == []


@pytest.mark.parametrize("design,kw", CASES)
def test_number_cells_stay_on_one_line_inside_their_column(design, kw):
    document, _ = _layout(design, **kw)
    rows = list(_item_rows(document))
    assert len(rows) == 5
    for cells in rows:
        for cell in cells[2:]:  # every cell after the item name: HSN, rates, quantities, amounts
            lines = _lines(cell)
            assert len(lines) <= 1, f"wrapped: {[_line_text(line) for line in lines]}"
            right = cell.content_box_x() + cell.width
            for line in lines:
                for text in (b for b in _walk(line) if getattr(b, "text", None)):
                    assert text.position_x + text.width <= right + 0.5, f"{text.text!r} spills out of its column"


@pytest.mark.parametrize("design,kw", CASES)
def test_every_number_sits_on_the_item_name_line(design, kw):
    document, _ = _layout(design, **kw)
    for cells in _item_rows(document):
        name_line = _lines(cells[1])[0]
        for cell in cells[2:]:
            lines = _lines(cell)
            if lines:
                assert abs(lines[0].position_y - name_line.position_y) <= 0.5


@pytest.mark.parametrize("design,kw", CASES)
def test_imei_numbers_never_break(design, kw):
    document, serials = _layout(design, **kw)
    texts = [_line_text(line) for cells in _item_rows(document) for line in _lines(cells[1])]
    for number in [n for nums in serials.values() for n in nums]:
        assert any(number in text for text in texts), f"{number} broken across lines"
