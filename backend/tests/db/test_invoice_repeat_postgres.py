"""Two saves of one "Create bill" under real row locks make one bill (#1225).

Two tabs (or two staff logins) open the same due bill in the composer and both tap
Create invoice. Each save locks the source bill's row before it writes anything; the
one that waited then reads the source with its repeat already moved to the other
tab's bill, and gets a 409. SQLite ignores FOR UPDATE, so this needs Postgres.
"""

from concurrent.futures import ThreadPoolExecutor

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

from app_main import app
from lock_helpers import wait_until_blocked
from src.core.config import settings
from test_quotation_convert_postgres import (  # noqa: F401
    _sales_counter,
    _seed_company,
    _stock,
    app_db,
    deployment,
    signed_in,
)
from test_quotation_invoice_locks_postgres import iso

pytestmark = pytest.mark.skipif(
    not settings.DATABASE_URL.startswith("postgres"),
    reason="row locks need Postgres",
)


def _body(tenant: dict, **extra) -> dict:
    return {
        "ledger_id": tenant["ledger"],
        "voucher_type": "sales",
        "items": [{"product_id": tenant["product"], "quantity": 1, "unit_price": 100}],
        **extra,
    }


def _invoices(app_db, company_id: int) -> list[tuple]:
    with app_db.owner_engine.connect() as conn:
        return conn.execute(text(
            "SELECT id, repeat_next_date IS NOT NULL FROM invoices WHERE company_id = :c ORDER BY id"
        ), {"c": company_id}).all()


def test_two_saves_of_one_create_bill_make_one_bill(app_db, signed_in):
    client = TestClient(app)
    tenant = _seed_company(client, signed_in, app_db, "alice@alpha.example", "Alpha Traders", "ALPHA-1")
    source = iso._ok(client.post("/api/invoices/", json=_body(tenant, repeat={"day": 1})))
    assert source["repeat_next_date"] is not None
    stock_before = _stock(app_db, tenant["product"])
    counter_before = _sales_counter(app_db, tenant["company"])
    body = _body(tenant, repeat={"day": 1}, repeat_from_invoice_id=source["id"])

    owner = app_db.owner_engine.connect()
    holding = owner.begin()
    owner.execute(text("SELECT id FROM invoices WHERE id = :id FOR UPDATE"), {"id": source["id"]})
    try:
        with ThreadPoolExecutor(max_workers=2) as pool:
            futures = [pool.submit(lambda: TestClient(app).post("/api/invoices/", json=body)) for _ in range(2)]
            wait_until_blocked(app_db, owner, holding, futures)
            holding.commit()
            responses = [future.result(timeout=30) for future in futures]
    finally:
        owner.close()

    statuses = sorted(response.status_code for response in responses)
    assert statuses == [200, 409], [response.text[:300] for response in responses]
    loser = next(response.json() for response in responses if response.status_code == 409)
    assert source["invoice_number"] in loser["detail"]

    # The source and exactly one new bill; only the new one carries the repeat.
    rows = _invoices(app_db, tenant["company"])
    assert len(rows) == 2
    assert rows == [(source["id"], False), (rows[1][0], True)]
    assert _stock(app_db, tenant["product"]) == stock_before - 1
    assert _sales_counter(app_db, tenant["company"]) == counter_before + 1
