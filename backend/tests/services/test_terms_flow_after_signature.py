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

import weasyprint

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
    assert html.index("Authorised Signatory") < html.index('class="terms terms--flow"')
    # The declaration cell keeps only the bank details.
    decl = html[html.index('<td class="decl">'):html.index('td class="sign">')]
    assert "Terms &amp; Conditions" not in decl


def test_classic_short_terms_stay_in_the_declaration_cell():
    invoice = make_invoice(3)
    invoice.company_terms_text = "1. Goods once sold will not be taken back. 2. Subject to Pune jurisdiction."
    html = _build_invoice_html(invoice, _products(), _accounts(), design=CLASSIC)
    assert html.index('class="terms"') < html.index("Authorised Signatory")
    assert 'class="terms terms--flow"' not in html


def test_the_threshold_is_strictly_more_than_a_thousand_characters():
    exactly = "a" * TERMS_FLOW_MIN_CHARS
    one_more = "a" * (TERMS_FLOW_MIN_CHARS + 1)
    invoice = make_invoice(3)
    invoice.company_terms_text = exactly
    assert 'terms--flow' not in _build_invoice_html(invoice, _products(), _accounts(), design=MODERN)
    invoice.company_terms_text = one_more
    assert 'terms--flow' in _build_invoice_html(invoice, _products(), _accounts(), design=MODERN)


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
