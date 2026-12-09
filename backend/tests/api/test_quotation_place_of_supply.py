"""A quotation or proforma keeps a place of supply, as a sales bill does (#1583).

A shop in Maharashtra quoting a customer in Karnataka who has no GSTIN must be able
to say so, get IGST, and have Convert and Duplicate carry it. Quotes saved before
the column keep their totals and read their tax heads from the GSTINs as before.
"""

import pytest
from quotation_helpers import (
    GST_KA,
    convert,
    create_ledger,
    create_product,
    create_quotation,
    ok,
    quotation_payload,
    seed_company,
)

from src.api.routes.public_share import reset_rate_limits
from src.core.config import settings
from src.models.quotation import Quotation


@pytest.fixture
def setup(client):
    seed_company(client)
    # No GSTIN, so nothing on the customer says which state they are in.
    walk_in = create_ledger(client, "Kavya Fabrics", gst="")
    return client, walk_in, create_product(client)


def _quote(client, ledger_id, product_id, **extra):
    # 10 x 100 at 18%: 1,000 taxable, 180 tax.
    return create_quotation(client, ledger_id, product_id, quantity=10, **extra)


def _update(client, quote, **extra):
    body = quotation_payload(quote["ledger_id"], quote["items"][0]["product_id"], quantity=10, **extra)
    body.pop("document_type")
    return ok(client.put(f"/api/quotations/{quote['id']}", json=body))


def _assert_igst(document):
    assert document["igst_amount"] == 180
    assert document["cgst_amount"] == 0 and document["sgst_amount"] == 0
    assert document["items"][0]["igst_amount"] == 180


def _assert_cgst_sgst(document):
    assert document["cgst_amount"] == 90 and document["sgst_amount"] == 90
    assert document["igst_amount"] == 0


@pytest.mark.parametrize("document_type", ["quotation", "proforma"])
def test_a_chosen_state_is_saved_and_gives_igst(setup, document_type):
    client, walk_in, product = setup
    quote = _quote(client, walk_in["id"], product["id"], document_type=document_type, place_of_supply="29")
    assert quote["place_of_supply"] == "29"
    _assert_igst(quote)
    assert quote["total_amount"] == 1180
    assert ok(client.get(f"/api/quotations/{quote['id']}"))["place_of_supply"] == "29"


def test_left_out_it_is_the_shops_own_state_for_a_customer_with_no_gstin(setup):
    client, walk_in, product = setup
    quote = _quote(client, walk_in["id"], product["id"])
    assert quote["place_of_supply"] == "27"
    _assert_cgst_sgst(quote)


def test_left_out_it_is_the_gstin_state_for_a_registered_customer(setup):
    client, _, product = setup
    registered = create_ledger(client, "Out of State", gst=GST_KA)
    quote = _quote(client, registered["id"], product["id"])
    assert quote["place_of_supply"] == "29"
    _assert_igst(quote)


def test_the_shops_own_state_gives_cgst_and_sgst(setup):
    client, walk_in, product = setup
    _assert_cgst_sgst(_quote(client, walk_in["id"], product["id"], place_of_supply="27"))


@pytest.mark.parametrize("code", ["99", "00", "2", "KA"])
def test_a_code_that_is_not_a_state_is_refused(setup, code):
    client, walk_in, product = setup
    response = client.post(
        "/api/quotations/", json=quotation_payload(walk_in["id"], product["id"], place_of_supply=code)
    )
    assert response.status_code == 422


def test_a_seller_with_no_gstin_has_no_place_of_supply(client):
    seed_company(client, gst="")
    walk_in = create_ledger(client, "Kavya Fabrics", gst="")
    product = create_product(client)
    quote = _quote(client, walk_in["id"], product["id"], place_of_supply="29")
    assert quote["place_of_supply"] is None
    _assert_cgst_sgst(quote)


def test_an_edit_keeps_it_unless_it_is_changed(setup):
    client, walk_in, product = setup
    quote = _quote(client, walk_in["id"], product["id"], document_type="proforma", place_of_supply="29")

    # An edit that says nothing of it keeps Karnataka and IGST.
    kept = _update(client, quote)
    assert kept["place_of_supply"] == "29"
    _assert_igst(kept)

    # Set back to the shop's state: CGST + SGST.
    home = _update(client, quote, place_of_supply="27")
    assert home["place_of_supply"] == "27"
    _assert_cgst_sgst(home)

    away = _update(client, quote, place_of_supply="29")
    _assert_igst(away)


def test_an_edit_to_another_customer_takes_that_customers_default(setup):
    client, walk_in, product = setup
    quote = _quote(client, walk_in["id"], product["id"], place_of_supply="29")
    other = create_ledger(client, "Another Walk-in", gst="")
    body = quotation_payload(other["id"], product["id"], quantity=10)
    body.pop("document_type")
    moved = ok(client.put(f"/api/quotations/{quote['id']}", json=body))
    assert moved["place_of_supply"] == "27"
    _assert_cgst_sgst(moved)


def test_convert_carries_it_with_no_tax_split_notice(setup):
    client, walk_in, product = setup
    quote = _quote(client, walk_in["id"], product["id"], document_type="proforma", place_of_supply="29")

    draft = ok(client.get(f"/api/quotations/{quote['id']}/conversion-draft"))
    assert draft["invoice"]["place_of_supply"] == "29"
    assert draft["quotation_interstate_supply"] is True
    assert "tax_split_changed" not in {warning["code"] for warning in draft["warnings"]}

    body = ok(convert(client, quote["id"]))
    assert body["place_of_supply"] == "29"
    assert body["igst_amount"] == 180 and body["cgst_amount"] == 0


def test_convert_by_a_caller_that_leaves_it_out_still_carries_it(setup):
    client, walk_in, product = setup
    quote = _quote(client, walk_in["id"], product["id"], place_of_supply="29")
    draft = ok(client.get(f"/api/quotations/{quote['id']}/conversion-draft"))
    payload = draft["invoice"]
    payload.pop("place_of_supply")
    body = ok(client.post(f"/api/quotations/{quote['id']}/convert", json=payload))
    assert body["place_of_supply"] == "29"
    assert body["igst_amount"] == 180


def test_convert_keeps_a_state_picked_on_the_invoice(setup):
    client, walk_in, product = setup
    quote = _quote(client, walk_in["id"], product["id"], place_of_supply="29")
    body = ok(convert(client, quote["id"], place_of_supply="27"))
    assert body["place_of_supply"] == "27"
    assert body["cgst_amount"] == 90


def test_duplicate_keeps_it(setup):
    client, walk_in, product = setup
    quote = _quote(client, walk_in["id"], product["id"], document_type="proforma", place_of_supply="29")
    body = ok(client.post(f"/api/quotations/{quote['id']}/duplicate"))
    assert body["id"] != quote["id"]
    assert body["place_of_supply"] == "29"
    _assert_igst(body)


def _make_old(db_session, quote_id: int) -> None:
    """A quote as saved before #1583: no place of supply."""
    row = db_session.get(Quotation, quote_id)
    row.place_of_supply = None
    db_session.commit()


def test_an_old_quote_keeps_its_totals_and_its_tax_heads(setup, db_session):
    client, walk_in, product = setup
    quote = _quote(client, walk_in["id"], product["id"])
    _make_old(db_session, quote["id"])

    reopened = ok(client.get(f"/api/quotations/{quote['id']}"))
    assert reopened["place_of_supply"] is None
    for field in ("taxable_amount", "cgst_amount", "sgst_amount", "igst_amount", "total_amount"):
        assert reopened[field] == quote[field], field

    draft = ok(client.get(f"/api/quotations/{quote['id']}/conversion-draft"))
    # Nothing to carry: the composer starts where a new bill would (#1463, #1480).
    assert draft["invoice"]["place_of_supply"] is None
    assert draft["quotation_interstate_supply"] is False

    # Duplicate gives the copy the default, the same heads as before.
    copy = ok(client.post(f"/api/quotations/{quote['id']}/duplicate"))
    assert copy["place_of_supply"] == "27"
    _assert_cgst_sgst(copy)


def test_an_old_quote_to_a_registered_customer_still_reads_igst(setup, db_session):
    client, _, product = setup
    registered = create_ledger(client, "Out of State", gst=GST_KA)
    quote = _quote(client, registered["id"], product["id"])
    _make_old(db_session, quote["id"])

    draft = ok(client.get(f"/api/quotations/{quote['id']}/conversion-draft"))
    assert draft["quotation_interstate_supply"] is True
    assert "tax_split_changed" not in {warning["code"] for warning in draft["warnings"]}


def test_an_edit_of_an_old_quote_stores_the_default(setup, db_session):
    client, walk_in, product = setup
    quote = _quote(client, walk_in["id"], product["id"])
    _make_old(db_session, quote["id"])
    edited = _update(client, quote)
    assert edited["place_of_supply"] == "27"
    _assert_cgst_sgst(edited)


def test_the_share_page_and_pdf_print_it_with_igst(setup, monkeypatch):
    client, walk_in, product = setup
    monkeypatch.setattr(settings, "SHARE_LINKS_ENABLED", True)
    reset_rate_limits()
    quote = _quote(client, walk_in["id"], product["id"], document_type="proforma", place_of_supply="29")

    pdf = client.get(f"/api/quotations/{quote['id']}/pdf")
    assert pdf.status_code == 200 and pdf.content.startswith(b"%PDF")

    token = ok(client.post("/api/share/", json={"resource_type": "quotation", "resource_id": quote["id"]}))["token"]
    document = client.get(f"/s/{token}/document.html")
    assert document.status_code == 200
    assert "Place of supply: Karnataka (29)" in document.text
    assert "IGST" in document.text
    assert "CGST" not in document.text
    reset_rate_limits()


def _set_gstin(client, ledger, gst):
    ok(client.put(f"/api/ledgers/{ledger['id']}", json={
        "name": ledger["name"], "address": ledger["address"], "gst": gst,
        "phone_number": ledger["phone_number"], "email": "", "website": "", "bank_name": "",
        "branch_name": "", "account_name": "", "account_number": "", "ifsc_code": "",
    }))


def test_a_place_that_only_followed_the_gstin_follows_a_new_one(setup):
    """Taken from the GSTIN, not picked: when the GSTIN moves state, Convert follows it and says so."""
    client, _, product = setup
    registered = create_ledger(client, "Registered Buyer", gst="27AADCB2230M1ZT")
    quote = _quote(client, registered["id"], product["id"])
    assert quote["place_of_supply"] == "27"
    _set_gstin(client, registered, GST_KA)

    draft = ok(client.get(f"/api/quotations/{quote['id']}/conversion-draft"))
    assert draft["invoice"]["place_of_supply"] == "29"
    assert "tax_split_changed" in {warning["code"] for warning in draft["warnings"]}


def test_a_picked_place_stays_when_the_customer_gets_a_gstin(setup):
    client, walk_in, product = setup
    quote = _quote(client, walk_in["id"], product["id"], place_of_supply="29")
    _set_gstin(client, walk_in, "27AADCB2230M1ZT")

    draft = ok(client.get(f"/api/quotations/{quote['id']}/conversion-draft"))
    assert draft["invoice"]["place_of_supply"] == "29"
    assert "tax_split_changed" not in {warning["code"] for warning in draft["warnings"]}


def test_a_default_home_state_follows_a_gstin_the_customer_gets_later(setup):
    """Left at the shop's state for a customer with no GSTIN, then they register in Karnataka."""
    client, walk_in, product = setup
    quote = _quote(client, walk_in["id"], product["id"])
    assert quote["place_of_supply"] == "27"
    _set_gstin(client, walk_in, GST_KA)

    draft = ok(client.get(f"/api/quotations/{quote['id']}/conversion-draft"))
    assert draft["invoice"]["place_of_supply"] == "29"
    assert "tax_split_changed" in {warning["code"] for warning in draft["warnings"]}
    invoice = ok(client.post(f"/api/quotations/{quote['id']}/convert", json=draft["invoice"]))
    assert invoice["igst_amount"] == 180


@pytest.mark.parametrize("document_type", ["quotation", "proforma"])
def test_a_duplicate_follows_a_new_gstin_when_the_place_was_only_the_default(setup, document_type):
    """#1629: the copy takes today's default and its tax heads, as Convert does."""
    client, _, product = setup
    registered = create_ledger(client, "Registered Buyer", gst=GST_KA)
    quote = _quote(client, registered["id"], product["id"], document_type=document_type)
    assert quote["place_of_supply"] == "29"
    _assert_igst(quote)
    _set_gstin(client, registered, "27AADCB2230M1ZT")

    copy = ok(client.post(f"/api/quotations/{quote['id']}/duplicate"))
    assert copy["place_of_supply"] == "27"
    _assert_cgst_sgst(copy)


@pytest.mark.parametrize("document_type", ["quotation", "proforma"])
def test_a_duplicate_keeps_a_picked_place_when_the_gstin_changes(setup, document_type):
    client, walk_in, product = setup
    quote = _quote(client, walk_in["id"], product["id"], document_type=document_type, place_of_supply="29")
    _set_gstin(client, walk_in, "27AADCB2230M1ZT")

    copy = ok(client.post(f"/api/quotations/{quote['id']}/duplicate"))
    assert copy["place_of_supply"] == "29"
    _assert_igst(copy)


@pytest.mark.parametrize("document_type", ["quotation", "proforma"])
def test_a_duplicate_of_an_old_quote_takes_todays_default(setup, db_session, document_type):
    client, walk_in, product = setup
    quote = _quote(client, walk_in["id"], product["id"], document_type=document_type)
    _make_old(db_session, quote["id"])
    _set_gstin(client, walk_in, GST_KA)

    copy = ok(client.post(f"/api/quotations/{quote['id']}/duplicate"))
    assert copy["place_of_supply"] == "29"
    _assert_igst(copy)
