"""Terms long enough to matter flow after the signature on A4 (#1418).

In the Modern footer's left column (payment + terms) and the Classic
declaration cell, very long terms grow the whole closing block, pushing
payment details, totals and signature onto a new page before they have to:
with a 2,000-character legal block, A4 page 1 fit 4 items where it fits 8.
Real shop terms are 100 to 400 characters. Now, longer than 1,000
characters, the terms flow after the closing block, the way A5's standard
layout always printed them.
"""

from __future__ import annotations

from decimal import Decimal

import weasyprint

from src.models.product import Product
from src.services.pdf_templates import _build_invoice_html
from src.services.pdf_templates.builders import TERMS_FLOW_MIN_CHARS
from src.services.pdf_templates.invoice_design import InvoiceDesign
from tests.services.test_pdf_paper import _accounts, _products, make_invoice

MODERN = InvoiceDesign("modern", "blue", "left")
CLASSIC = InvoiceDesign("classic", "black", "centre")


def _long_terms(count: int = 4) -> str:
    """About 350 characters per line: past the 1,000-character threshold."""
    return "\n".join(
        f"{n}. " + "This agreement is governed by the laws of India and subject to the exclusive jurisdiction of the courts of Pune, Maharashtra, and no other forum shall apply to any dispute arising out of it. " * 2
        for n in range(1, count + 1)
    )


def test_modern_long_terms_flow_after_the_signature():
    invoice = make_invoice(3)
    invoice.company_terms_text = _long_terms()
    html = _build_invoice_html(invoice, _products(), _accounts(), design=MODERN)
    assert html.index("Authorised Signatory") < html.index('class="terms terms--flow"')
    # The footer's left column keeps only the payment details.
    left = html[html.index('<div class="left">'):html.index('<div class="right">')]
    assert "Terms &amp; Conditions" not in left


def test_modern_short_terms_stay_in_the_footer():
    invoice = make_invoice(3)
    invoice.company_terms_text = "1. Goods once sold will not be taken back. 2. Subject to Pune jurisdiction."
    html = _build_invoice_html(invoice, _products(), _accounts(), design=MODERN)
    assert html.index('class="terms"') < html.index("Authorised Signatory")
    assert 'class="terms terms--flow"' not in html


def test_classic_long_terms_flow_after_the_signature():
    invoice = make_invoice(3)
    invoice.company_terms_text = _long_terms()
    html = _build_invoice_html(invoice, _products(), _accounts(), design=CLASSIC)
    # The heading and the terms are one box now, so the box styling applies.
    assert html.index("Authorised Signatory") < html.index('<div class="terms--flow"><h5>')
    assert 'class="terms terms--flow"' not in html
    # The declaration cell keeps only the bank details.
    decl = html[html.index('<td class="decl">'):html.index('td class="sign">')]
    assert "Terms &amp; Conditions" not in decl


def test_classic_short_terms_stay_in_the_declaration_cell():
    invoice = make_invoice(3)
    invoice.company_terms_text = "1. Goods once sold will not be taken back. 2. Subject to Pune jurisdiction."
    html = _build_invoice_html(invoice, _products(), _accounts(), design=CLASSIC)
    assert html.index('class="terms"') < html.index("Authorised Signatory")
    assert 'class="terms--flow"' not in html


def test_the_threshold_is_strictly_more_than_a_thousand_characters():
    exactly = "a" * TERMS_FLOW_MIN_CHARS
    one_more = "a" * (TERMS_FLOW_MIN_CHARS + 1)
    invoice = make_invoice(3)
    invoice.company_terms_text = exactly
    assert 'class="terms terms--flow"' not in _build_invoice_html(invoice, _products(), _accounts(), design=MODERN)
    invoice.company_terms_text = one_more
    assert 'class="terms terms--flow"' in _build_invoice_html(invoice, _products(), _accounts(), design=MODERN)


def _walk(box):
    stack = [box]
    while stack:
        current = stack.pop()
        yield current
        stack.extend(current.children)


def _page_texts(document) -> list[str]:
    return [
        " ".join(b.text for b in _walk(page._page_box) if hasattr(b, "text"))
        for page in document.pages
    ]


def _typical_bill(count: int, terms_text: str):
    """A bill shaped like a real one: short names, no description or discount
    filler, one bank account (as in test_pdf_paper)."""
    products = [Product(id=n, name=f"Item {n}", sku=f"S{n}", hsn_sac="84713010", unit="Pieces") for n in (1, 2, 3)]
    invoice = make_invoice(count)
    invoice.company_name = "Shree Ganesh Traders"
    invoice.ledger_name = "Vertex Systems"
    invoice.reference_notes = None
    invoice.shipping_address = None
    invoice.shipping_address_label = None
    invoice.discount_type = invoice.discount_value = invoice.tcs_amount = invoice.tcs_rate = None
    invoice.company_logo_data = invoice.company_logo_mime_type = invoice.company_additional_info = None
    invoice.company_terms_text = terms_text
    for item in invoice.items:
        item.description = item.discount_type = item.discount_value = None
        item.quantity, item.unit_price = Decimal("2"), Decimal("500")
        item.taxable_amount, item.tax_amount, item.line_total = Decimal("1000"), Decimal("180"), Decimal("1180")
        item.cgst_amount = item.sgst_amount = Decimal("90")
        item.gst_rate = Decimal("18")
    return invoice, products


def test_standard_a4_long_terms_start_on_the_signature_page():
    # The Standard layout's separate terms block may split now, so with about
    # 1,300 characters the terms start right under the signature on page 1 and
    # flow on, instead of the whole block jumping to page 2 (#1418).
    invoice, products = _typical_bill(8, _long_terms())
    assert TERMS_FLOW_MIN_CHARS < len(invoice.company_terms_text)
    html = _build_invoice_html(invoice, products, _accounts()[:1])
    assert 'class="invoice-sheet__terms"' in html
    assert 'invoice-sheet__sign-row' in html
    pages = _page_texts(weasyprint.HTML(string=html).render())
    assert len(pages) >= 2, len(pages)
    first = pages[0].lower()
    assert "total due" in first, len(pages)
    assert "authorised signatory" in first, len(pages)
    assert "this agreement" in first, len(pages)


def test_long_terms_still_render_to_pdf():
    # The flow block is inside the sheet div, same fonts and page rules, so
    # WeasyPrint still renders it: a smoke test over both designs.
    for design in (MODERN, CLASSIC):
        invoice = make_invoice(3)
        invoice.company_terms_text = _long_terms()
        html = _build_invoice_html(invoice, _products(), _accounts(), design=design)
        pages = weasyprint.HTML(string=html).render()
        assert len(pages.pages) >= 1
        blob = pages.write_pdf()
        assert blob.startswith(b"%PDF")
