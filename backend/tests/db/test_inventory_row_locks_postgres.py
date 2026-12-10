"""A stock write waits for a held inventory row lock and keeps a concurrent update.

Stock changes read the inventory row, add to it and write it back. Without
FOR UPDATE two writers read the same quantity and the later write silently drops
the earlier one. SQLite ignores FOR UPDATE, so the API suite cannot show this.

Each test holds the inventory row from a separate connection, starts the request,
and changes the quantity from that connection before letting go: the request must
have waited, and must add to the quantity it finds after the wait. Skipped when
DATABASE_URL is not Postgres.
"""

from concurrent.futures import ThreadPoolExecutor
import threading

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

from app_main import app
from src.core.config import settings
from test_quotation_bounds_postgres import tenant  # noqa: F401
from test_quotation_convert_postgres import _stock, app_db, deployment, signed_in  # noqa: F401
from test_quotation_invoice_locks_postgres import _call, _pile_up_behind_a_lock

pytestmark = pytest.mark.skipif(
    not settings.DATABASE_URL.startswith("postgres"),
    reason="row locks need Postgres",
)

LOCK_STOCK = "SELECT id FROM inventory WHERE product_id = :id FOR UPDATE"
CONCURRENT_RECEIPT = 50  # the other writer's committed change, made while the lock is held


def _receive_stock_while_held(product_id: int):
    def receive(owner):
        owner.execute(
            text("UPDATE inventory SET quantity = quantity + :n WHERE product_id = :id"),
            {"n": CONCURRENT_RECEIPT, "id": product_id},
        )
    return receive


def test_inventory_adjustment_waits_and_keeps_a_concurrent_update(app_db, tenant):
    product = tenant["product"]
    before = _stock(app_db, product)

    [response] = _pile_up_behind_a_lock(
        app_db, LOCK_STOCK, product,
        [_call("POST", "/api/inventory/adjust", json={"product_id": product, "quantity": 7})],
        while_held=_receive_stock_while_held(product),
    )

    assert response.status_code == 200, response.text
    assert _stock(app_db, product) == before + CONCURRENT_RECEIPT + 7


def test_invoice_waits_and_keeps_a_concurrent_update(app_db, tenant):
    product = tenant["product"]
    before = _stock(app_db, product)
    body = {
        "ledger_id": tenant["ledger"],
        "voucher_type": "sales",
        "items": [{"product_id": product, "quantity": 2, "unit_price": 100}],
    }

    [response] = _pile_up_behind_a_lock(
        app_db, LOCK_STOCK, product,
        [_call("POST", "/api/invoices/", json=body)],
        while_held=_receive_stock_while_held(product),
    )

    assert response.status_code == 200, response.text
    assert _stock(app_db, product) == before + CONCURRENT_RECEIPT - 2


def test_two_adjustments_both_land(app_db, tenant):
    product = tenant["product"]
    before = _stock(app_db, product)
    adjust = lambda quantity: _call("POST", "/api/inventory/adjust", json={"product_id": product, "quantity": quantity})

    responses = _pile_up_behind_a_lock(app_db, LOCK_STOCK, product, [adjust(3), adjust(4)])

    assert [r.status_code for r in responses] == [200, 200], [r.text[:200] for r in responses]
    assert _stock(app_db, product) == before + 7


# Issue #1425: a target set works the change out from the row it locked, not from
# what the client read earlier, so a write that lands meanwhile can't add on top.
TARGET = 25


def test_a_target_set_waits_and_sets_the_number_over_a_concurrent_update(app_db, tenant):
    product = tenant["product"]

    [response] = _pile_up_behind_a_lock(
        app_db, LOCK_STOCK, product,
        [_call("POST", "/api/inventory/adjust", json={"product_id": product, "target_quantity": TARGET})],
        while_held=_receive_stock_while_held(product),
    )

    assert response.status_code == 200, response.text
    assert _stock(app_db, product) == TARGET


def test_two_target_sets_at_once_leave_the_stock_at_the_number(app_db, tenant):
    product = tenant["product"]
    set_to = lambda: _call("POST", "/api/inventory/adjust", json={"product_id": product, "target_quantity": TARGET})

    responses = _pile_up_behind_a_lock(app_db, LOCK_STOCK, product, [set_to(), set_to()])

    assert [r.status_code for r in responses] == [200, 200], [r.text[:200] for r in responses]
    assert _stock(app_db, product) == TARGET


# Issue #1453: a product created with maintain_inventory=False has no inventory row
# even after inventory tracking is turned on without setting initial stock.
CREATE_ROW = (
    "INSERT INTO inventory (company_id, product_id, quantity) "
    "SELECT company_id, id, 0 FROM products WHERE id = :id"
)


def _inventory_row_count(db, product_id: int) -> int:
    with db.owner_engine.connect() as conn:
        return conn.execute(
            text("SELECT count(*) FROM inventory WHERE product_id = :p"), {"p": product_id}
        ).scalar_one()


def _product_without_inventory(client, db, sku: str) -> int:
    created = client.post("/api/products/", json={
        "sku": sku,
        "name": f"Product {sku}",
        "price": 100,
        "gst_rate": 18,
        "maintain_inventory": False,
    })
    assert created.status_code == 200, created.text
    product_id = created.json()["id"]
    activated = client.put(f"/api/products/{product_id}/with-inventory", json={"status": "active"})
    assert activated.status_code == 200, activated.text
    assert _inventory_row_count(db, product_id) == 0
    return product_id


def test_first_adjustment_survives_a_concurrent_first_insert(app_db, tenant):
    product_id = _product_without_inventory(tenant["client"], app_db, "DET-1")

    [response] = _pile_up_behind_a_lock(
        app_db,
        CREATE_ROW,
        product_id,
        [_call("POST", "/api/inventory/adjust", json={"product_id": product_id, "quantity": 5})],
    )

    assert response.status_code == 200, response.text
    assert _stock(app_db, product_id) == 5


def test_two_first_adjustments_at_once_both_land(app_db, tenant):
    product_id = _product_without_inventory(tenant["client"], app_db, "RACE-1")
    ready = threading.Barrier(2)

    def adjust():
        thread_client = TestClient(app)
        ready.wait(timeout=10)
        return thread_client.post("/api/inventory/adjust", json={"product_id": product_id, "quantity": 5})

    with ThreadPoolExecutor(max_workers=2) as pool:
        responses = [future.result(timeout=30) for future in [pool.submit(adjust), pool.submit(adjust)]]

    assert [r.status_code for r in responses] == [200, 200], [r.text[:200] for r in responses]
    assert _stock(app_db, product_id) == 10


def test_failed_first_adjustment_leaves_no_inventory_row(app_db, tenant):
    product_id = _product_without_inventory(tenant["client"], app_db, "FAIL-1")

    response = tenant["client"].post(
        "/api/inventory/adjust", json={"product_id": product_id, "quantity": -1}
    )

    assert response.status_code == 400, response.text
    assert _inventory_row_count(app_db, product_id) == 0
