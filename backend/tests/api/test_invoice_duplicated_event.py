"""Analytics: how many bills are made with Duplicate (`source` and `invoice_duplicated`)."""

import pytest

from src.api.routes import invoices
from tests.api.test_invoice_duplicate import _create_invoice, _create_ledger, _create_product


@pytest.fixture
def events(monkeypatch):
    captured = []
    monkeypatch.setattr(invoices, "track", lambda *args: captured.append(args))
    return captured


def _body(product, ledger, **extra):
    return {
        "ledger_id": ledger["id"],
        "items": [{"product_id": product["id"], "quantity": 1, "unit_price": 100, "gst_rate": 18}],
        **extra,
    }


def _names(events):
    return [event for event, _, _ in events]


def test_plain_bill_is_source_new_and_not_duplicated(client, events):
    product = _create_product(client, "EVNEW", "New")
    ledger = _create_ledger(client)

    assert client.post("/api/invoices/", json=_body(product, ledger)).status_code == 200

    assert _names(events) == ["invoice_created"]
    assert events[0][2]["source"] == "new"


def test_composer_duplicate_tracks_source_and_invoice_duplicated(client, events):
    product = _create_product(client, "EVDUP", "Dup")
    ledger = _create_ledger(client)
    original = _create_invoice(client, product["id"], ledger["id"])
    events.clear()

    res = client.post("/api/invoices/", json=_body(product, ledger, duplicated_from_invoice_id=original["id"]))

    assert res.status_code == 200, res.text
    assert _names(events) == ["invoice_created", "invoice_duplicated"]
    assert events[0][2]["source"] == "duplicate"
    event, _, properties = events[1]
    assert properties == {"source_invoice_id": original["id"], "invoice_id": res.json()["id"]}


def test_unknown_source_invoice_is_not_counted_as_duplicate(client, events):
    product = _create_product(client, "EVBAD", "Bad")
    ledger = _create_ledger(client)

    assert client.post("/api/invoices/", json=_body(product, ledger, duplicated_from_invoice_id=987654)).status_code == 200

    assert _names(events) == ["invoice_created"]
    assert events[0][2]["source"] == "new"


def test_endpoint_duplicate_also_tracks_invoice_duplicated(client, events):
    product = _create_product(client, "EVEP", "Endpoint")
    ledger = _create_ledger(client)
    original = _create_invoice(client, product["id"], ledger["id"])
    events.clear()

    res = client.post(f"/api/invoices/{original['id']}/duplicate")

    assert res.status_code == 200, res.text
    assert _names(events) == ["invoice_created", "invoice_duplicated"]
    assert events[1][2] == {"source_invoice_id": original["id"], "invoice_id": res.json()["id"]}


def test_analytics_field_stays_out_of_the_api_schema(client):
    """It is for the composer only: keeps the MCP tool list (a running token cost) unchanged."""
    schema = client.get("/openapi.json").json()["components"]["schemas"]["InvoiceCreate"]
    assert "duplicated_from_invoice_id" not in schema["properties"]
