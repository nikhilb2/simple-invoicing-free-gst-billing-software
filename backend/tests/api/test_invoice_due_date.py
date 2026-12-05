"""Tests for the due-date check: a bill cannot be due before its invoice date (#1250)."""


def _seed_ledger_and_product(client):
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


def _payload(ledger_id, product_id, invoice_date=None, due_date=None):
    payload = {
        "ledger_id": ledger_id,
        "items": [{"product_id": product_id, "quantity": 1, "unit_price": 100}],
    }
    if invoice_date is not None:
        payload["invoice_date"] = invoice_date
    if due_date is not None:
        payload["due_date"] = due_date
    return payload


def test_create_invoice_rejects_due_date_before_invoice_date(client):
    ledger_id, product_id = _seed_ledger_and_product(client)
    response = client.post(
        "/api/invoices/",
        json=_payload(
            ledger_id, product_id, invoice_date="2026-12-01", due_date="2026-11-01"
        ),
    )
    assert response.status_code == 422, response.text
    assert "Due date can't be before the invoice date" in response.text


def test_create_invoice_allows_due_date_equal_to_invoice_date(client):
    ledger_id, product_id = _seed_ledger_and_product(client)
    response = client.post(
        "/api/invoices/",
        json=_payload(
            ledger_id, product_id, invoice_date="2026-12-01", due_date="2026-12-01"
        ),
    )
    assert response.status_code == 200, response.text


def test_create_invoice_rejects_past_due_date_when_invoice_date_omitted(client):
    # No invoice date: the service fills in today, then refuses the past due date.
    ledger_id, product_id = _seed_ledger_and_product(client)
    response = client.post(
        "/api/invoices/", json=_payload(ledger_id, product_id, due_date="2026-11-01")
    )
    assert response.status_code == 422, response.text
    assert "Due date can't be before the invoice date" in response.text


def test_update_invoice_rejects_due_date_before_invoice_date(client):
    # The edit route takes the same InvoiceCreate payload, so the check covers it too.
    ledger_id, product_id = _seed_ledger_and_product(client)
    created = client.post(
        "/api/invoices/",
        json=_payload(
            ledger_id, product_id, invoice_date="2026-12-01", due_date="2026-12-05"
        ),
    )
    assert created.status_code == 200, created.text
    invoice_id = created.json()["id"]
    response = client.put(
        f"/api/invoices/{invoice_id}",
        json=_payload(
            ledger_id, product_id, invoice_date="2026-12-01", due_date="2026-11-01"
        ),
    )
    assert response.status_code == 422, response.text
    assert "Due date can't be before the invoice date" in response.text
