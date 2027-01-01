"""A bill with several items short of stock is refused once, listing every one."""

import pytest

SALES_GSTIN = "27ABCDE1234F1Z0"

MANY_DETAIL_TAIL = (
    "Add stock for these products and try again. If you don't keep count of their stock, "
    "edit the products and turn off stock counting (Maintain inventory) instead."
)


def _ledger(client, name: str = "Stock Buyer") -> int:
    response = client.post(
        "/api/ledgers/",
        json={
            "name": name, "address": "Mumbai", "gst": SALES_GSTIN,
            "phone_number": "9999999999", "email": "buyer@example.com", "website": "",
            "bank_name": "", "branch_name": "", "account_name": "",
            "account_number": "", "ifsc_code": "",
        },
    )
    assert response.status_code == 200, response.text
    return response.json()["id"]


def _product(client, name: str, *, stock: int = 0, maintain_inventory: bool = True) -> int:
    response = client.post(
        "/api/products/",
        json={
            "sku": name.upper().replace(" ", "-"), "name": name, "price": 100, "gst_rate": 5,
            "maintain_inventory": maintain_inventory, "initial_quantity": stock,
        },
    )
    assert response.status_code == 200, response.text
    return response.json()["id"]


def _bill(ledger_id: int, lines: list[tuple[int, int]]) -> dict:
    return {
        "ledger_id": ledger_id,
        "voucher_type": "sales",
        "tax_inclusive": False,
        "apply_round_off": False,
        "items": [
            {"product_id": product_id, "quantity": quantity, "unit_price": 100}
            for product_id, quantity in lines
        ],
    }


def _short(product_id: int, name: str, available: str, required: str) -> dict:
    return {
        "product_id": product_id, "product_name": name,
        "available": available, "required": required,
    }


@pytest.fixture
def shop(client):
    ledger_id = _ledger(client)
    return {
        "client": client,
        "ledger_id": ledger_id,
        "toor": _product(client, "Toor Dal 1kg"),
        "rice": _product(client, "Basmati Rice 5kg"),
        "sugar": _product(client, "Sugar 1kg"),
    }


def test_three_short_products_get_one_refusal_listing_all_in_bill_order(shop):
    client = shop["client"]
    # Bill order differs from creation order: sugar, toor, rice.
    response = client.post(
        "/api/invoices/",
        json=_bill(shop["ledger_id"], [(shop["sugar"], 10), (shop["toor"], 5), (shop["rice"], 2)]),
    )

    assert response.status_code == 400, response.text
    body = response.json()
    assert body["code"] == "insufficient_stock"
    assert body["shortages"] == [
        _short(shop["sugar"], "Sugar 1kg", "0", "10"),
        _short(shop["toor"], "Toor Dal 1kg", "0", "5"),
        _short(shop["rice"], "Basmati Rice 5kg", "0", "2"),
    ]


def test_top_level_fields_are_the_first_short_product(shop):
    client = shop["client"]
    response = client.post(
        "/api/invoices/",
        json=_bill(shop["ledger_id"], [(shop["toor"], 5), (shop["rice"], 2), (shop["sugar"], 10)]),
    )

    body = response.json()
    assert response.status_code == 400
    assert body["product_id"] == shop["toor"]
    assert body["product_name"] == "Toor Dal 1kg"
    assert body["available"] == "0"
    assert body["required"] == "5"


def test_one_short_product_keeps_todays_body_and_detail_plus_a_list_of_one(shop):
    client = shop["client"]
    enough = _product(client, "Jaggery 1kg", stock=50)
    response = client.post(
        "/api/invoices/",
        json=_bill(shop["ledger_id"], [(enough, 3), (shop["rice"], 2)]),
    )

    assert response.status_code == 400
    assert response.json() == {
        "detail": (
            "Insufficient inventory for Basmati Rice 5kg: only 0 in stock, and this invoice "
            "needs 2. Add stock for this product and try again. If you don't keep count of "
            "its stock, edit the product and turn off stock counting (Maintain inventory) instead."
        ),
        "code": "insufficient_stock",
        "product_id": shop["rice"],
        "product_name": "Basmati Rice 5kg",
        "available": "0",
        "required": "2",
        "shortages": [_short(shop["rice"], "Basmati Rice 5kg", "0", "2")],
    }


def test_two_or_more_short_products_get_the_combined_detail_text(shop):
    client = shop["client"]
    response = client.post(
        "/api/invoices/",
        json=_bill(shop["ledger_id"], [(shop["toor"], 5), (shop["rice"], 2), (shop["sugar"], 10)]),
    )

    assert response.status_code == 400
    assert response.json()["detail"] == (
        "Not enough stock for 3 items on this invoice: Toor Dal 1kg (0 in stock, needs 5), "
        "Basmati Rice 5kg (0 in stock, needs 2), Sugar 1kg (0 in stock, needs 10). "
        + MANY_DETAIL_TAIL
    )


def test_products_with_enough_stock_or_without_stock_counting_are_left_out(shop):
    client = shop["client"]
    enough = _product(client, "Jaggery 1kg", stock=50)
    uncounted = _product(client, "Delivery Service", maintain_inventory=False)
    response = client.post(
        "/api/invoices/",
        json=_bill(
            shop["ledger_id"],
            [(shop["toor"], 5), (enough, 50), (uncounted, 4), (shop["sugar"], 10)],
        ),
    )

    assert response.status_code == 400
    body = response.json()
    assert [s["product_id"] for s in body["shortages"]] == [shop["toor"], shop["sugar"]]
    assert "2 items" in body["detail"]
    assert "Jaggery" not in body["detail"]
    assert "Delivery Service" not in body["detail"]


def test_same_product_on_two_lines_is_listed_once_with_its_total(shop):
    client = shop["client"]
    response = client.post(
        "/api/invoices/",
        json=_bill(shop["ledger_id"], [(shop["toor"], 2), (shop["rice"], 1), (shop["toor"], 3)]),
    )

    assert response.status_code == 400
    assert response.json()["shortages"] == [
        _short(shop["toor"], "Toor Dal 1kg", "0", "5"),
        _short(shop["rice"], "Basmati Rice 5kg", "0", "1"),
    ]


def test_bill_with_enough_stock_for_everything_still_saves(shop):
    client = shop["client"]
    a = _product(client, "Salt 1kg", stock=10)
    b = _product(client, "Tea 250g", stock=10)
    response = client.post("/api/invoices/", json=_bill(shop["ledger_id"], [(a, 10), (b, 4)]))

    assert response.status_code == 200, response.text


def test_nothing_is_saved_when_the_bill_is_refused(shop):
    client = shop["client"]
    before = client.get("/api/invoices/").json()
    response = client.post(
        "/api/invoices/",
        json=_bill(shop["ledger_id"], [(shop["toor"], 5), (shop["rice"], 2)]),
    )

    assert response.status_code == 400
    assert client.get("/api/invoices/").json() == before


def test_editing_a_bill_to_two_short_products_lists_both(shop):
    client = shop["client"]
    a = _product(client, "Salt 1kg", stock=10)
    b = _product(client, "Tea 250g", stock=10)
    saved = client.post("/api/invoices/", json=_bill(shop["ledger_id"], [(a, 4)]))
    assert saved.status_code == 200, saved.text

    # As for any edit, `available` is what is on hand now (6 salt) and `required` is
    # what the change takes out on top of the old bill (12 - 4 = 8).
    response = client.put(
        f"/api/invoices/{saved.json()['id']}",
        json=_bill(shop["ledger_id"], [(a, 12), (b, 11), (shop["toor"], 1)]),
    )

    assert response.status_code == 400, response.text
    body = response.json()
    assert body["code"] == "insufficient_stock"
    assert body["product_id"] == a
    assert body["shortages"] == [
        _short(a, "Salt 1kg", "6", "8"),
        _short(b, "Tea 250g", "10", "11"),
        _short(shop["toor"], "Toor Dal 1kg", "0", "1"),
    ]
    assert body["detail"].startswith("Not enough stock for 3 items on this invoice: ")
