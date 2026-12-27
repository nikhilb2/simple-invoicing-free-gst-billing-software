"""A bill with no due date is never due or overdue (issue 1944).

The Dues list, its filters and sort, the ageing strip and the dashboard all read
the real due date. Payment auto-allocation still treats the invoice date as the
due date, so the oldest bill is paid first.
"""

from datetime import timedelta

from src.services.gst_tax_service import india_today

from tests.api.test_invoice_dues_allocations import (
    _add_inventory,
    _create_invoice,
    _create_ledger,
    _create_product,
)


def _day(offset):
    return (india_today() + timedelta(days=offset)).isoformat()


def _three_bills(client):
    """No due date dated 10 days ago (100), a real past due date (200), a future one (300)."""
    ledger_id = _create_ledger(client)
    product_id = _create_product(client)
    _add_inventory(client, product_id)
    no_date = _create_invoice(client, ledger_id, product_id, 100, None, _day(-10))
    past = _create_invoice(client, ledger_id, product_id, 200, _day(-3), _day(-15))
    future = _create_invoice(client, ledger_id, product_id, 300, _day(7), _day(-1))
    return ledger_id, product_id, no_date, past, future


def _dues(client, **params):
    response = client.get("/api/invoices/dues", params=params)
    assert response.status_code == 200, response.text
    return response.json()


def _ids(client, **params):
    return [item["id"] for item in _dues(client, **params)["items"]]


def test_the_list_returns_no_due_date_and_no_due_in_days(client):
    _, _, no_date, past, future = _three_bills(client)
    assert no_date["due_date"] is None

    items = {item["id"]: item for item in _dues(client)["items"]}
    assert items[no_date["id"]]["due_date"] is None
    assert items[no_date["id"]]["due_in_days"] is None
    assert items[past["id"]]["due_in_days"] == -3
    assert items[future["id"]]["due_in_days"] == 7


def test_windows_skip_the_bill_and_all_dues_keeps_it(client):
    _, _, no_date, past, future = _three_bills(client)

    assert no_date["id"] in _ids(client)
    assert no_date["id"] in _ids(client, search=no_date["invoice_number"])
    # Overdue: due before today.
    assert _ids(client, due_date_to=_day(-1)) == [past["id"]]
    # Next 7 days, a custom window, and an exact date.
    assert _ids(client, due_date_from=_day(0), due_date_to=_day(7)) == [future["id"]]
    assert _ids(client, due_date_from=_day(7), due_date_to=_day(7)) == [future["id"]]
    # The bill's own date is not a due date for any window.
    assert _ids(client, due_date_from=_day(-10), due_date_to=_day(-10)) == []


def test_ageing_has_its_own_bucket_and_the_others_exclude_the_bill(client):
    _, _, no_date, _, _ = _three_bills(client)

    body = client.get("/api/invoices/dues/ageing").json()
    assert [bucket["key"] for bucket in body["buckets"]][-2:] == ["over_90", "no_due_date"]
    buckets = {bucket["key"]: bucket for bucket in body["buckets"]}
    assert buckets["no_due_date"] == {
        "key": "no_due_date", "label": "No due date", "invoice_count": 1, "total_remaining": 100,
    }
    assert (buckets["not_yet_due"]["invoice_count"], buckets["not_yet_due"]["total_remaining"]) == (1, 300)
    assert (buckets["1_30"]["invoice_count"], buckets["1_30"]["total_remaining"]) == (1, 200)
    assert body["total_invoice_count"] == 3
    assert body["total_remaining"] == 600

    # A window drops it from the ageing too, as it does from the list.
    windowed = client.get("/api/invoices/dues/ageing", params={"due_date_to": _day(-1)}).json()
    assert windowed["total_invoice_count"] == 1


def test_sort_puts_bills_with_no_due_date_last_by_invoice_date(client):
    ledger_id, product_id, no_date, past, future = _three_bills(client)
    older_no_date = _create_invoice(client, ledger_id, product_id, 50, None, _day(-20))
    expected = [past["id"], future["id"], older_no_date["id"], no_date["id"]]

    assert _ids(client) == expected
    assert _ids(client, sort="due-date-asc") == expected


def test_dashboard_overdue_leaves_the_bill_out_but_outstanding_keeps_it(client):
    _three_bills(client)

    receivables = client.get("/api/dashboard/metrics").json()["receivables"]
    assert receivables["overdue_count"] == 1
    assert receivables["overdue_amount"] == 200
    assert receivables["outstanding_amount"] == 600


def test_payment_auto_allocation_still_pays_the_oldest_bill_first(client):
    ledger_id, _, no_date, past, future = _three_bills(client)

    response = client.get(
        f"/api/ledgers/{ledger_id}/unpaid-invoices",
        params={"voucher_type": "receipt", "amount": 150},
    )
    assert response.status_code == 200, response.text
    by_id = {row["id"]: row for row in response.json()}
    # The no-due-date bill sorts by its invoice date (10 days ago), which is
    # before the other bill's due date (3 days ago), so it is paid first.
    assert by_id[no_date["id"]]["suggested_allocation_amount"] == 100
    assert by_id[past["id"]]["suggested_allocation_amount"] == 50
    assert not by_id[future["id"]]["suggested_allocation_amount"]
