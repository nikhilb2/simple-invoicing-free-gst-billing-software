"""Supplier bills still to pay: /dues and /dues/ageing with voucher_type=purchase.

Every expected figure is worked out by hand. GST is 0, so a bill's total is its price.
"""

from datetime import timedelta

import pytest

from src.services.gst_tax_service import india_today
from tests.api.tds_helpers import add_sections, create_ledger, create_product, enable_purchase_tds, post_voucher
from tests.api.test_tenant_isolation import (  # noqa: F401  (act_as and shared_hosting are fixtures)
    _create_company,
    _headers,
    _ok,
    _user,
    act_as,
    shared_hosting,
)

DUES = "/api/invoices/dues"
AGEING = "/api/invoices/dues/ageing"


def _day(offset):
    return (india_today() + timedelta(days=offset)).isoformat()


def _bill(client, party, price, *, due=None, dated=-60, kind="purchase", number=None, quantity=1):
    """A bill dated and due so many days from today; no due date when `due` is left out."""
    payload = {
        "ledger_id": party,
        "voucher_type": kind,
        "invoice_date": _day(dated),
        "items": [{"product_id": create_product(client, price, gst_rate=0), "quantity": quantity, "unit_price": price}],
    }
    if due is not None:
        payload["due_date"] = _day(due)
    if number is not None:
        payload["supplier_invoice_number"] = number
    return _ok(client.post("/api/invoices/", json=payload))


def _pay(client, party, amount, allocations=(), kind="payment"):
    rows = [{"invoice_id": bill["id"], "allocated_amount": cash, **more} for bill, cash, more in allocations]
    return _ok(post_voucher(client, party, amount, rows, f"{_day(0)}T00:00:00", voucher_type=kind))


def _to_pay(client, **params):
    return _ok(client.get(DUES, params={"voucher_type": "purchase", **params}))


def _late(client, **params):
    """{bucket: (bills, amount)} for the buckets that hold something."""
    body = _ok(client.get(AGEING, params={"voucher_type": "purchase", **params}))
    assert body["total_remaining"] == sum(bucket["total_remaining"] for bucket in body["buckets"])
    return {b["key"]: (b["invoice_count"], b["total_remaining"]) for b in body["buckets"] if b["invoice_count"]}


@pytest.fixture
def three_bills(client):
    """40,000 is 42 days late, 25,000 is 21 days late and 10,000 is due in 15 days."""
    return [
        _bill(client, create_ledger(client, name), price, due=due, number=number)
        for name, price, due, number in [
            ("Shakti Traders", 40000, -42, "ST/114"),
            ("Bharat Packaging", 25000, -21, "BP-9"),
            ("Anand Supplies", 10000, 15, "AS-77"),
        ]
    ]


def test_75000_to_pay_of_which_65000_is_late(client, three_bills):
    body = _to_pay(client)
    assert [(b["ledger_name"], b["outstanding_amount"], b["due_in_days"]) for b in body["items"]] == [
        ("Shakti Traders", 40000, -42), ("Bharat Packaging", 25000, -21), ("Anand Supplies", 10000, 15),
    ]
    assert _late(client) == {"31_60": (1, 40000), "1_30": (1, 25000), "not_yet_due": (1, 10000)}

    # Purchases are on the credit side, as in the invoice list.
    assert (body["summary"]["credit_total"], body["summary"]["debit_total"]) == (75000, 0)
    assert body["summary"]["total_listed"] == 75000


def test_supplier_bills_stay_out_of_what_customers_owe(client, three_bills):
    sale = _bill(client, create_ledger(client, "Customer"), 500, due=-5, kind="sales")

    for params in ({}, {"voucher_type": "sales"}):
        body = _ok(client.get(DUES, params=params))
        assert [b["id"] for b in body["items"]] == [sale["id"]]
        assert (body["summary"]["credit_total"], body["summary"]["debit_total"]) == (0, 500)
        assert _ok(client.get(AGEING, params=params))["total_remaining"] == 500
    receivables = _ok(client.get("/api/dashboard/metrics"))["receivables"]
    assert (receivables["outstanding_amount"], receivables["overdue_amount"]) == (500, 500)
    assert receivables["unpaid_count"] == 1

    assert sale["id"] not in [b["id"] for b in _to_pay(client)["items"]]


def test_only_money_allocated_to_a_bill_lowers_it(client, three_bills):
    first, second, _ = three_bills
    part = _pay(client, first["ledger_id"], 15000, [(first, 15000, {})])
    _pay(client, second["ledger_id"], 25000, [(second, 25000, {})])
    _pay(client, first["ledger_id"], 9000)  # not allocated to any bill
    assert _late(client) == {"31_60": (1, 25000), "not_yet_due": (1, 10000)}
    row = _to_pay(client)["items"][0]
    assert (row["total_amount"], row["paid_amount"], row["outstanding_amount"]) == (40000, 15000, 25000)

    _ok(client.delete(f"/api/payments/{part['id']}"))
    assert _late(client)["31_60"] == (1, 40000)


def test_an_opening_balance_is_not_a_bill(client):
    party = {"address": "Mumbai", "phone_number": "9999999999", "opening_balance": -7000}
    _ok(client.post("/api/ledgers/", json={"name": "Old supplier", **party}))
    assert _to_pay(client)["items"] == []


def test_tds_we_kept_back_settles_a_bill_like_cash(client, db_session):
    section = add_sections(db_session)["prof"]
    enable_purchase_tds(db_session, client=client)
    party = create_ledger(client, "BuildCo Pvt Ltd", pan="AABCB1234C", party_type="company")
    part = _bill(client, party, 50000, due=-10)
    settled = _bill(client, party, 20000, due=-10)
    _pay(client, party, 38000, [
        (part, 20000, {"tds_amount": 5000, "tds_section_id": section.id}),
        (settled, 18000, {"tds_amount": 2000, "tds_section_id": section.id}),
    ])
    assert [(b["id"], b["tds_amount"], b["outstanding_amount"]) for b in _to_pay(client)["items"]] == [
        (part["id"], 5000, 25000)
    ]


def test_a_supplier_credit_note_lowers_the_bill_and_a_cancelled_bill_is_gone(client):
    party = create_ledger(client, "Supplier")
    bill = _bill(client, party, 100, due=-5, quantity=10)
    cancelled = _bill(client, party, 999, due=-5)
    _ok(client.delete(f"/api/invoices/{cancelled['id']}"))
    _ok(client.post("/api/credit-notes/", json={
        "ledger_id": party,
        "invoice_ids": [bill["id"]],
        "credit_note_type": "return",
        "direction": "inward",
        "supplier_credit_note_number": "CN-1",
        "supplier_credit_note_date": _day(0),
        "items": [{"invoice_id": bill["id"], "invoice_item_id": bill["items"][0]["id"], "quantity": 3}],
    }), 201)
    assert _late(client) == {"1_30": (1, 700)}


def test_a_bill_with_no_due_date_is_never_late(client):
    bill = _bill(client, create_ledger(client, "Supplier"), 300, dated=-31)
    assert bill["due_date"] is None
    row = _to_pay(client)["items"][0]
    assert (row["due_date"], row["due_in_days"]) == (None, None)
    assert _late(client) == {"no_due_date": (1, 300)}
    assert _to_pay(client, due_date_to=_day(-1))["items"] == []
    assert _to_pay(client, due_date_from=_day(0))["items"] == []


@pytest.mark.parametrize("owed_to_us,net", [(40, -60), (100, 0), (250, 150)])
def test_a_supplier_who_also_owes_us_keeps_the_bill_on_the_list(client, owed_to_us, net):
    party = create_ledger(client, "Both sides")
    bill = _bill(client, party, 100, due=-3)
    _bill(client, party, owed_to_us, due=-3, kind="sales")

    rows = _to_pay(client)["items"]
    assert [(r["id"], r["outstanding_amount"]) for r in rows] == [(bill["id"], 100)]
    assert (rows[0]["ledger_payable_amount"], rows[0]["ledger_net_receivable"]) == (100, net)
    assert _late(client) == {"1_30": (1, 100)}
    # The customer side still hides a party we owe as much or more.
    assert _ok(client.get(DUES))["total"] == (1 if net > 0 else 0)


def test_filters_sorting_and_pages_work_on_bills(client, three_bills):
    shakti, bharat, anand = (bill["id"] for bill in three_bills)

    def ids(**params):
        listed = [b["id"] for b in _to_pay(client, **params)["items"]]
        params.pop("sort", None)
        assert sum(count for count, _ in _late(client, **params).values()) == len(listed)
        return listed

    assert ids(ledger_id=three_bills[1]["ledger_id"]) == [bharat]
    assert ids(search="anand") == [anand]
    assert ids(search="st/114") == [shakti]  # the number on the supplier's own bill
    assert ids(search=three_bills[1]["invoice_number"]) == [bharat]
    assert ids(due_date_to=_day(-1)) == [shakti, bharat]
    assert ids(due_date_from=_day(0), due_date_to=_day(15)) == [anand]
    assert ids(sort="customer-asc") == [anand, bharat, shakti]
    assert ids(sort="amount-desc") == [shakti, bharat, anand]

    page = _to_pay(client, page=2, page_size=2)
    assert [b["id"] for b in page["items"]] == [anand]
    assert (page["total"], page["total_pages"]) == (3, 2)


def test_the_suppliers_number_is_searched_on_bills_only(client):
    _bill(client, create_ledger(client, "Customer"), 100, due=-3, kind="sales", number="ONLY-ON-SALE")
    assert _ok(client.get(DUES, params={"search": "ONLY-ON-SALE"}))["items"] == []


def test_each_company_lists_its_own_bills(client, db_session, shared_hosting, act_as):  # noqa: F811
    act_as(_user(db_session, "owner@example.com"))
    first, second = _create_company(client, "First Shop"), _create_company(client, "Second Shop")
    for company, price in ((first, 100), (second, 900)):
        client.headers.update(_headers(company))
        _bill(client, create_ledger(client, "Supplier"), price, due=-3, dated=-3)
    for company, price in ((first, 100), (second, 900)):
        client.headers.update(_headers(company))
        assert [b["outstanding_amount"] for b in _to_pay(client)["items"]] == [price]
        assert _late(client) == {"1_30": (1, price)}


@pytest.mark.parametrize("path", [DUES, AGEING])
def test_an_unknown_voucher_type_is_refused(client, path):
    assert client.get(path, params={"voucher_type": "payment"}).status_code == 422
