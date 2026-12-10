"""A bill cannot fall due before its invoice date (#1250)."""

from datetime import timedelta

from src.services.gst_tax_service import india_today

MESSAGE = "Due date can't be before the invoice date"


def _ledger_and_product(client):
    ledger = client.post(
        "/api/ledgers/",
        json={
            "name": "Due Date Ledger",
            "address": "Mumbai",
            "gst": "27ABCDE1234F1Z0",
            "phone_number": "9999999999",
            "email": "ledger@example.com",
        },
    )
    assert ledger.status_code == 200, ledger.text
    product = client.post(
        "/api/products/",
        json={
            "sku": "DUE-DATE",
            "name": "Due Date Product",
            "price": 100,
            "gst_rate": 0,
            "initial_quantity": 10,
        },
    )
    assert product.status_code == 200, product.text
    return ledger.json()["id"], product.json()["id"]


def _bill(ledger_id, product_id, **dates):
    return {
        "ledger_id": ledger_id,
        "items": [{"product_id": product_id, "quantity": 1, "unit_price": 100}],
        **dates,
    }


def _create(client, **dates):
    ledger_id, product_id = _ledger_and_product(client)
    response = client.post("/api/invoices/", json=_bill(ledger_id, product_id, **dates))
    return response, ledger_id, product_id


def test_create_refuses_a_due_date_before_the_invoice_date(client):
    response, _, _ = _create(client, invoice_date="2026-12-01", due_date="2026-11-01")
    assert response.status_code == 422, response.text
    assert MESSAGE in response.text


def test_create_allows_a_due_date_on_the_invoice_date(client):
    response, _, _ = _create(client, invoice_date="2026-12-01", due_date="2026-12-01")
    assert response.status_code == 200, response.text
    assert response.json()["due_date"].startswith("2026-12-01")


def test_create_without_invoice_date_refuses_a_due_date_before_today(client):
    # No invoice date means today in India, which the schema cannot see.
    yesterday = (india_today() - timedelta(days=1)).isoformat()
    response, _, _ = _create(client, due_date=yesterday)
    assert response.status_code == 422, response.text
    assert MESSAGE in response.text


def test_edit_refuses_a_due_date_before_the_invoice_date(client):
    created, ledger_id, product_id = _create(
        client, invoice_date="2026-12-01", due_date="2026-12-05"
    )
    assert created.status_code == 200, created.text
    response = client.put(
        f"/api/invoices/{created.json()['id']}",
        json=_bill(ledger_id, product_id, invoice_date="2026-12-01", due_date="2026-11-01"),
    )
    assert response.status_code == 422, response.text
    assert MESSAGE in response.text


def test_edit_without_invoice_date_checks_the_stored_date(client):
    created, ledger_id, product_id = _create(
        client, invoice_date="2026-12-01", due_date="2026-12-05"
    )
    assert created.status_code == 200, created.text
    invoice_id = created.json()["id"]

    response = client.put(
        f"/api/invoices/{invoice_id}",
        json=_bill(ledger_id, product_id, due_date="2026-11-01"),
    )

    assert response.status_code == 422, response.text
    assert MESSAGE in response.text
    stored = client.get(f"/api/invoices/{invoice_id}").json()
    assert stored["invoice_date"].startswith("2026-12-01")
    assert stored["due_date"].startswith("2026-12-05")
