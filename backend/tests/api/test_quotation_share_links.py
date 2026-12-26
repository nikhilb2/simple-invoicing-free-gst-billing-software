"""Sharing a quotation by public link: the same document, the same note, no way to pay."""

from datetime import date, timedelta
from urllib.parse import unquote

import pytest
from quotation_helpers import (
    GST_KA,
    convert,
    create_ledger,
    create_product,
    create_quotation,
    ok,
    seed_company,
)

from src.api.routes.public_share import reset_rate_limits
from src.core.config import settings
from src.models.company import CompanyProfile
from src.models.company_account import CompanyAccount
from src.services.pdf_templates.quotation_template import (
    NOT_A_TAX_INVOICE_NOTE,
    NOT_A_TAX_INVOICE_NOTE_COMPOSITION,
)


@pytest.fixture(autouse=True)
def _clean_rate_limits():
    reset_rate_limits()
    yield
    reset_rate_limits()


@pytest.fixture(autouse=True)
def _share_on(monkeypatch):
    monkeypatch.setattr(settings, "SHARE_LINKS_ENABLED", True)


@pytest.fixture
def setup(client):
    seed_company(client)
    return client, create_ledger(client), create_product(client)


def _link(client, quote) -> dict:
    return ok(client.post("/api/share/", json={"resource_type": "quotation", "resource_id": quote["id"]}))


def _set_registration(client, composition):
    registration = {"gst_registration_type": "regular"}
    if composition:
        registration = {
            "gst_registration_type": "composition",
            "composition_category": "trader",
            "composition_since": date.today().isoformat(),
        }
    ok(client.put("/api/company/gst-registration", json=registration))


@pytest.mark.parametrize("composition", [False, True])
@pytest.mark.parametrize("document_type, title, party, amount", [
    ("quotation", "Quotation", "Quoted to", "Quoted total"),
    ("proforma", "Proforma Invoice", "Issued to", "Proforma total"),
])
def test_page_names_the_document_and_carries_the_note(setup, document_type, title, party, amount, composition):
    client, ledger, product = setup
    _set_registration(client, composition)
    quote = create_quotation(client, ledger["id"], product["id"], document_type=document_type)
    token = _link(client, quote)["token"]

    page = client.get(f"/s/{token}")
    assert page.status_code == 200
    assert f"{title} {quote['quotation_number']}" in page.text
    assert party in page.text and amount in page.text
    assert "Billed to" not in page.text
    if composition:
        assert NOT_A_TAX_INVOICE_NOTE_COMPOSITION in page.text
        assert NOT_A_TAX_INVOICE_NOTE not in page.text
    else:
        assert NOT_A_TAX_INVOICE_NOTE in page.text
        assert NOT_A_TAX_INVOICE_NOTE_COMPOSITION not in page.text


def test_pdf_and_document_routes_serve_the_quotation_template(setup):
    client, ledger, product = setup
    quote = create_quotation(client, ledger["id"], product["id"], document_type="proforma")
    token = _link(client, quote)["token"]

    pdf = client.get(f"/s/{token}/pdf?download=1")
    assert pdf.status_code == 200
    assert pdf.content.startswith(b"%PDF")
    assert f"proforma_{quote['quotation_number']}.pdf" in pdf.headers["content-disposition"]

    document = client.get(f"/s/{token}/document.html")
    assert document.status_code == 200
    assert "Proforma Invoice" in document.text
    assert "This is not a tax invoice" in document.text
    assert "Tax Invoice" not in document.text


def test_no_upi_offer_even_when_the_company_has_one(setup, db_session):
    client, ledger, product = setup
    company = db_session.query(CompanyProfile).first()
    company.show_upi_pay_button = True
    company.show_pay_qr_on_invoice = True
    db_session.add(CompanyAccount(
        company_id=company.id,
        account_type="bank",
        display_name="Main",
        bank_name="State Bank",
        account_number="1234567890",
        ifsc_code="SBIN0001234",
        upi_vpa="acme@upi",
        is_active=True,
        created_by=1,
    ))
    db_session.commit()

    for document_type in ("quotation", "proforma"):
        quote = create_quotation(client, ledger["id"], product["id"], document_type=document_type)
        token = _link(client, quote)["token"]
        page = client.get(f"/s/{token}").text
        assert "acme@upi" not in page
        assert "upi://" not in page
        assert 'id="pay"' not in page
        document = client.get(f"/s/{token}/document.html").text
        assert "pay-qr__img" not in document
        assert "Scan to view" not in document


def test_cancelled_quotation_is_the_standard_dead_link(setup):
    client, ledger, product = setup
    quote = create_quotation(client, ledger["id"], product["id"])
    token = _link(client, quote)["token"]
    ok(client.post(f"/api/quotations/{quote['id']}/cancel"))

    page = client.get(f"/s/{token}")
    assert page.status_code == 404
    assert quote["quotation_number"] not in page.text
    assert client.get(f"/s/{token}/pdf").status_code == 404
    assert client.get(f"/s/{token}/document.html").status_code == 404


def test_share_link_works_again_once_the_invoice_is_restored(setup):
    """Cancel invoice, cancel quote, restore invoice: the quote is converted and its link serves again (#886)."""
    client, ledger, product = setup
    quote = create_quotation(client, ledger["id"], product["id"])
    token = _link(client, quote)["token"]
    invoice = ok(convert(client, quote["id"]))
    ok(client.delete(f"/api/invoices/{invoice['id']}"))
    ok(client.post(f"/api/quotations/{quote['id']}/cancel"))
    assert client.get(f"/s/{token}").status_code == 404

    ok(client.post(f"/api/invoices/{invoice['id']}/restore"))

    assert client.get(f"/s/{token}").status_code == 200
    assert client.get(f"/s/{token}/pdf").status_code == 200
    assert client.get(f"/s/{token}/document.html").status_code == 200


def test_revoked_share_link_stays_revoked_once_the_invoice_is_restored(setup):
    client, ledger, product = setup
    quote = create_quotation(client, ledger["id"], product["id"])
    link = _link(client, quote)
    token = link["token"]
    invoice = ok(convert(client, quote["id"]))
    assert client.delete(f"/api/share/{link['id']}").status_code == 204
    ok(client.delete(f"/api/invoices/{invoice['id']}"))
    ok(client.post(f"/api/quotations/{quote['id']}/cancel"))

    ok(client.post(f"/api/invoices/{invoice['id']}/restore"))

    assert ok(client.get(f"/api/quotations/{quote['id']}"))["status"] == "converted"
    assert client.get(f"/s/{token}").status_code == 404
    assert client.get(f"/s/{token}/pdf").status_code == 404
    assert client.get(f"/s/{token}/document.html").status_code == 404


def test_restoring_the_invoice_leaves_a_deleted_ledgers_quote_without_a_link(setup):
    """Invoice moved to ledger B, ledger A deleted: restoring revives neither the quote nor its link (#886)."""
    client, ledger, product = setup
    ledger_b = create_ledger(client, name="Other Customer", gst=GST_KA)
    quote = create_quotation(client, ledger["id"], product["id"])
    token = _link(client, quote)["token"]
    invoice = ok(convert(client, quote["id"]))
    ok(client.put(f"/api/invoices/{invoice['id']}", json={
        "ledger_id": ledger_b["id"],
        "voucher_type": "sales",
        "items": [{"product_id": product["id"], "quantity": 1, "unit_price": 100}],
    }))
    ok(client.delete(f"/api/invoices/{invoice['id']}"))
    ok(client.post(f"/api/ledgers/{ledger['id']}/delete-with-entries"))

    ok(client.post(f"/api/invoices/{invoice['id']}/restore"))

    assert ok(client.get(f"/api/quotations/{quote['id']}"))["status"] == "cancelled"
    assert client.get(f"/s/{token}").status_code == 404
    assert client.post(
        "/api/share/", json={"resource_type": "quotation", "resource_id": quote["id"]}
    ).status_code == 404


def test_cancelled_quotation_cannot_get_a_new_link(setup):
    client, ledger, product = setup
    quote = create_quotation(client, ledger["id"], product["id"])
    ok(client.post(f"/api/quotations/{quote['id']}/cancel"))
    response = client.post("/api/share/", json={"resource_type": "quotation", "resource_id": quote["id"]})
    assert response.status_code == 404


def test_unknown_quotation_cannot_get_a_link(setup):
    client, _, _ = setup
    response = client.post("/api/share/", json={"resource_type": "quotation", "resource_id": 999})
    assert response.status_code == 404


def test_a_quotation_id_is_not_an_invoice_id(setup):
    """Same integer, different table: a link names its resource type, not just an id."""
    client, ledger, product = setup
    quote = create_quotation(client, ledger["id"], product["id"])
    invoice_response = client.post("/api/share/", json={"resource_type": "invoice", "resource_id": quote["id"]})
    assert invoice_response.status_code == 404


def test_link_is_idempotent_and_counts_views(setup):
    client, ledger, product = setup
    quote = create_quotation(client, ledger["id"], product["id"])
    first = _link(client, quote)
    assert _link(client, quote)["token"] == first["token"]
    client.get(f"/s/{first['token']}")
    (listed,) = ok(client.get("/api/share/", params={"resource_type": "quotation", "resource_id": quote["id"]}))
    assert listed["view_count"] == 1


def test_page_says_valid_until_then_expired(setup):
    client, ledger, product = setup
    quote = create_quotation(client, ledger["id"], product["id"], valid_until=(date.today() + timedelta(days=3)).isoformat())
    token = _link(client, quote)["token"]
    assert f"Valid until {(date.today() + timedelta(days=3)):%d %b %Y}." in client.get(f"/s/{token}").text

    past = date.today() - timedelta(days=40)
    old = create_quotation(
        client, ledger["id"], product["id"],
        quotation_date=past.isoformat(),
        valid_until=(past + timedelta(days=30)).isoformat(),
    )
    token = _link(client, old)["token"]
    page = client.get(f"/s/{token}")
    assert page.status_code == 200
    assert f"This quotation expired on {(past + timedelta(days=30)):%d %b %Y}." in page.text


def test_declined_is_not_shown_as_a_live_offer(setup):
    client, ledger, product = setup
    quote = create_quotation(client, ledger["id"], product["id"], valid_until=(date.today() + timedelta(days=3)).isoformat())
    token = _link(client, quote)["token"]
    ok(client.post(f"/api/quotations/{quote['id']}/status", json={"status": "declined"}))
    page = client.get(f"/s/{token}").text
    assert "This quotation was declined." in page
    assert "Valid until" not in page


def test_page_says_when_it_became_an_invoice(setup):
    client, ledger, product = setup
    quote = create_quotation(client, ledger["id"], product["id"])
    token = _link(client, quote)["token"]
    ok(convert(client, quote["id"]))
    assert "has been converted to an invoice" in client.get(f"/s/{token}").text


@pytest.mark.parametrize("document_type, label", [("quotation", "quotation"), ("proforma", "proforma invoice")])
@pytest.mark.parametrize("composition", [False, True])
def test_converted_notice_follows_the_issued_bill_after_a_scheme_change(setup, document_type, label, composition):
    client, ledger, product = setup
    _set_registration(client, composition)
    quote = create_quotation(client, ledger["id"], product["id"], document_type=document_type)
    token = _link(client, quote)["token"]
    ok(convert(client, quote["id"]))
    expected = (
        f"This {label} has been turned into a bill of supply." if composition
        else f"This {label} has been converted to an invoice."
    )
    assert expected in client.get(f"/s/{token}").text

    _set_registration(client, not composition)
    assert expected in client.get(f"/s/{token}").text


# ---------------------------------------------------------------------------
# Series prefixes a plain filename cannot carry
# ---------------------------------------------------------------------------

def _with_prefix(client, ledger, product, prefix: str) -> dict:
    series = next(row for row in ok(client.get("/api/invoice-series/")) if row["voucher_type"] == "quotation")
    kept = {key: series[key] for key in ("suffix", "include_year", "year_format", "separator", "pad_digits")}
    ok(client.put(f"/api/invoice-series/{series['id']}", json={**kept, "prefix": prefix}))
    return create_quotation(client, ledger["id"], product["id"])


def _encoded_filename(header: str) -> str:
    return unquote(header.split("filename*=UTF-8''", 1)[1])


def _plain_filename(header: str) -> str:
    return header.split('filename="', 1)[1].split('"', 1)[0]


@pytest.mark.parametrize("prefix", ["कोट", 'Q"T'])
def test_owner_pdf_survives_any_series_prefix(setup, prefix):
    client, ledger, product = setup
    quote = _with_prefix(client, ledger, product, prefix)

    response = client.get(f"/api/quotations/{quote['id']}/pdf")
    assert response.status_code == 200
    header = response.headers["content-disposition"]
    assert header.startswith("attachment; ")
    assert prefix in _encoded_filename(header)
    assert _plain_filename(header).isascii()


@pytest.mark.parametrize("prefix", ["कोट", 'Q"T'])
def test_share_link_pdf_survives_any_series_prefix(setup, prefix):
    client, ledger, product = setup
    quote = _with_prefix(client, ledger, product, prefix)
    token = _link(client, quote)["token"]

    response = client.get(f"/s/{token}/pdf?download=1")
    assert response.status_code == 200
    header = response.headers["content-disposition"]
    assert header.startswith("attachment; ")
    assert prefix in _encoded_filename(header)
    assert _plain_filename(header).isascii()


def test_a_plain_number_keeps_a_plain_filename(setup):
    client, ledger, product = setup
    quote = create_quotation(client, ledger["id"], product["id"])
    header = client.get(f"/api/quotations/{quote['id']}/pdf").headers["content-disposition"]
    assert header == f'attachment; filename="quotation_{quote["quotation_number"]}.pdf"'
