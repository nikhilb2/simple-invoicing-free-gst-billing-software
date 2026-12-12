import json
from datetime import datetime, timedelta, timezone
from decimal import Decimal

from src.schemas.marketplace import (
    BrowseListingOut,
    ConnectionOut,
    ListingOut,
    OrderOut,
)


def test_marketplace_timestamps_serialize_as_utc():
    naive_dt = datetime(2026, 12, 11, 12, 0, 0)
    ist_dt = datetime(2026, 12, 11, 17, 30, 0, tzinfo=timezone(timedelta(hours=5, minutes=30)))

    conn = ConnectionOut(
        id=1,
        company_id=1,
        base_url="https://example.com",
        status="active",
        last_sync_at=naive_dt,
        registered_at=ist_dt,
        created_at=None,
    )
    conn_json = json.loads(conn.model_dump_json())
    assert conn_json["last_sync_at"] == "2026-12-11T12:00:00+00:00"
    assert conn_json["registered_at"] == "2026-12-11T12:00:00+00:00"
    assert conn_json["created_at"] is None

    listing = ListingOut(
        id=1,
        company_id=1,
        product_id=1,
        title="Item",
        asking_price=Decimal("100.00"),
        status="active",
        last_published_at=naive_dt,
    )
    listing_json = json.loads(listing.model_dump_json())
    assert listing_json["last_published_at"] == "2026-12-11T12:00:00+00:00"

    browse = BrowseListingOut(
        listing_id="lst_1",
        available_quantity_as_of=naive_dt,
    )
    browse_json = json.loads(browse.model_dump_json())
    assert browse_json["available_quantity_as_of"] == "2026-12-11T12:00:00+00:00"

    order = OrderOut(
        id=1,
        company_id=1,
        side="sell",
        remote_order_id="ord_1",
        state="pending",
        posting_state="pending",
        order_placed_at=naive_dt,
        expires_at=naive_dt,
        accepted_at=naive_dt,
        closed_at=naive_dt,
        seller_invoice_date=naive_dt,
        posted_at=naive_dt,
    )
    order_json = json.loads(order.model_dump_json())
    for field in (
        "order_placed_at",
        "expires_at",
        "accepted_at",
        "closed_at",
        "seller_invoice_date",
        "posted_at",
    ):
        assert order_json[field] == "2026-12-11T12:00:00+00:00"
