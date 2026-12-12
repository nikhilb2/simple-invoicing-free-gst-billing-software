"""Invoice, credit note and receipt PDFs download whatever the series prefix is (#1732).

A document number comes from its series prefix, and a prefix can hold text a plain
``filename="..."`` header cannot: Devanagari is not Latin-1, so building the response
raised a 500, and a double quote closed the filename early. Quotation PDFs already went
through ``content_disposition()``; these routes now do too.

GSTR-1 holds the sales and credit-note series of a company with a GSTIN to letters,
digits, "-" and "/", so those prefixes are set on a company without one. The receipt
series has no such rule.
"""

from datetime import date
from urllib.parse import unquote

import pytest
from quotation_helpers import create_ledger, create_product, ok, seed_company

DEVANAGARI = "बिल"
QUOTE = 'AB"C'


@pytest.fixture
def setup(client):
    seed_company(client, gst="")
    return client, create_ledger(client, gst=""), create_product(client)


def _set_prefix(client, voucher_type: str, prefix: str) -> None:
    series = next(row for row in ok(client.get("/api/invoice-series/")) if row["voucher_type"] == voucher_type)
    kept = {key: series[key] for key in ("suffix", "include_year", "year_format", "separator", "pad_digits")}
    ok(client.put(f"/api/invoice-series/{series['id']}", json={**kept, "prefix": prefix}))


def _sale(client, ledger, product) -> dict:
    return ok(client.post("/api/invoices/", json={
        "ledger_id": ledger["id"],
        "voucher_type": "sales",
        "invoice_date": date.today().isoformat(),
        "due_date": date.today().isoformat(),
        "items": [{"product_id": product["id"], "quantity": 2, "unit_price": 100}],
    }))


def _credit_note(client, sale) -> dict:
    return ok(client.post("/api/credit-notes/", json={
        "ledger_id": sale["ledger_id"],
        "invoice_ids": [sale["id"]],
        "credit_note_type": "return",
        "direction": "outward",
        "items": [{"invoice_id": sale["id"], "invoice_item_id": sale["items"][0]["id"], "quantity": 1}],
    }), 201)


def _receipt(client, sale) -> dict:
    return ok(client.post("/api/payments/", json={
        "ledger_id": sale["ledger_id"],
        "voucher_type": "receipt",
        "amount": 50,
        "mode": "cash",
        "invoice_allocations": [{"invoice_id": sale["id"], "allocated_amount": 50}],
    }))


def _invoice_pdf(client, ledger, product):
    sale = _sale(client, ledger, product)
    return sale["invoice_number"], client.get(f"/api/invoices/{sale['id']}/pdf")


def _credit_note_pdf(client, ledger, product):
    note = _credit_note(client, _sale(client, ledger, product))
    return note["credit_note_number"], client.get(f"/api/credit-notes/{note['id']}/pdf")


def _receipt_pdf(client, ledger, product):
    payment = _receipt(client, _sale(client, ledger, product))
    return payment["payment_number"], client.get(f"/api/payments/{payment['id']}/pdf")


DOCUMENTS = [
    pytest.param("sales", _invoice_pdf, "attachment", id="invoice"),
    pytest.param("credit_note", _credit_note_pdf, "inline", id="credit_note"),
    # Receipts and payments share the "payment" series.
    pytest.param("payment", _receipt_pdf, "inline", id="receipt"),
]


def _encoded_filename(header: str) -> str:
    return unquote(header.split("filename*=UTF-8''", 1)[1])


def _plain_filename(header: str) -> str:
    return header.split('filename="', 1)[1].split('"', 1)[0]


@pytest.mark.parametrize("prefix", [DEVANAGARI, QUOTE])
@pytest.mark.parametrize("voucher_type, download, disposition", DOCUMENTS)
def test_pdf_survives_any_series_prefix(setup, voucher_type, download, disposition, prefix):
    client, ledger, product = setup
    _set_prefix(client, voucher_type, prefix)

    number, response = download(client, ledger, product)

    assert prefix in number
    assert response.status_code == 200, response.text
    assert response.content.startswith(b"%PDF")
    header = response.headers["content-disposition"]
    assert header.startswith(f"{disposition}; ")
    assert prefix in _encoded_filename(header)
    assert _plain_filename(header).isascii()
    assert '"' not in _plain_filename(header)


@pytest.mark.parametrize("voucher_type, download, disposition", DOCUMENTS)
def test_a_plain_number_keeps_a_plain_filename(setup, voucher_type, download, disposition):
    client, ledger, product = setup

    number, response = download(client, ledger, product)

    assert response.status_code == 200, response.text
    assert "filename*" not in response.headers["content-disposition"]
    assert response.headers["content-disposition"].startswith(f'{disposition}; filename="')
    assert number.replace("/", "_") in response.headers["content-disposition"].replace("/", "_")
