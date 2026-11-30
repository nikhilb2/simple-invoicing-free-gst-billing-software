"""Repeat a bill every month, and the "Bills due to repeat" list (#1225)."""

from datetime import date, datetime
from decimal import Decimal

import pytest

from src.models.company import CompanyProfile
from src.models.inventory import Inventory
from src.models.invoice import Invoice
from src.models.product import Product
from src.services import invoice_repeat
from src.services.invoice_repeat import LAST_DAY, day_in_month, first_due_date, month_after


# --- date maths ----------------------------------------------------------------


@pytest.mark.parametrize("bill_date,day,expected", [
    (date(2026, 11, 1), 1, date(2026, 12, 1)),
    (date(2026, 11, 20), 5, date(2026, 12, 5)),
    (date(2026, 11, 30), 28, date(2026, 12, 28)),
    (date(2026, 12, 15), 1, date(2027, 1, 1)),  # over the year end
    (date(2027, 1, 31), LAST_DAY, date(2027, 2, 28)),  # not a leap year
    (date(2028, 1, 31), LAST_DAY, date(2028, 2, 29)),  # leap year
    (date(2026, 3, 31), LAST_DAY, date(2026, 4, 30)),
])
def test_first_due_date_is_the_day_in_the_month_after_the_bill(bill_date, day, expected):
    assert first_due_date(bill_date, day) == expected


@pytest.mark.parametrize("day", range(1, 29))
def test_every_day_1_to_28_exists_in_every_month(day):
    for month in range(1, 13):
        assert day_in_month(2027, month, day) == date(2027, month, day)


def test_last_day_follows_the_month_and_comes_back_after_february():
    assert month_after(date(2027, 1, 31), LAST_DAY) == date(2027, 2, 28)
    assert month_after(date(2027, 2, 28), LAST_DAY) == date(2027, 3, 31)
    assert month_after(date(2028, 2, 29), LAST_DAY) == date(2028, 3, 31)


# --- helpers -------------------------------------------------------------------


@pytest.fixture
def today(monkeypatch):
    """Set India's date for the repeat rules: today.set(date(2026, 12, 1))."""
    class _Today:
        value = date(2026, 11, 30)

        def set(self, value: date) -> None:
            self.value = value

    holder = _Today()
    monkeypatch.setattr(invoice_repeat, "india_today", lambda: holder.value)
    return holder


def _product(client, sku: str = "RENT", *, serial: bool = False) -> int:
    res = client.post("/api/products/", json={
        "sku": sku, "name": f"Product {sku}", "price": 15000, "gst_rate": 18,
        "maintain_inventory": True, "initial_quantity": 100,
    })
    assert res.status_code == 200, res.text
    return res.json()["id"]


def _ledger(client, name: str = "Mehta Associates") -> int:
    res = client.post("/api/ledgers/", json={
        "name": name, "address": "1 Main Rd", "gst": "27AADCB2230M1ZT", "phone_number": "9876543210",
        "email": "", "website": "", "bank_name": "", "branch_name": "", "account_name": "",
        "account_number": "", "ifsc_code": "", "opening_balance": 0,
    })
    assert res.status_code == 200, res.text
    return res.json()["id"]


def _payload(ledger_id: int, product_id: int, *, on: str = "2026-11-01", repeat=None, **extra) -> dict:
    body = {
        "ledger_id": ledger_id,
        "voucher_type": "sales",
        "invoice_date": on,
        "items": [{"product_id": product_id, "quantity": 1, "unit_price": 15000}],
        **extra,
    }
    if repeat is not None:
        body["repeat"] = repeat
    return body


@pytest.fixture
def setup(client):
    return {"ledger": _ledger(client), "product": _product(client)}


def _create(client, setup, **kwargs) -> dict:
    res = client.post("/api/invoices/", json=_payload(setup["ledger"], setup["product"], **kwargs))
    assert res.status_code == 200, res.text
    return res.json()


def _due(client) -> dict:
    res = client.get("/api/invoices/due-to-repeat")
    assert res.status_code == 200, res.text
    return res.json()


def _due_ids(client) -> list[int]:
    return [row["id"] for row in _due(client)["items"]]


# --- turning it on --------------------------------------------------------------


def test_a_bill_saved_with_day_1_on_1_nov_is_next_due_on_1_dec(client, setup, today):
    bill = _create(client, setup, repeat={"day": 1})

    assert (bill["repeat_day"], bill["repeat_until"], bill["repeat_next_date"]) == (1, None, "2026-12-01")
    fetched = client.get(f"/api/invoices/{bill['id']}").json()
    assert fetched["repeat_next_date"] == "2026-12-01"


def test_a_bill_without_repeat_carries_none(client, setup, today):
    bill = _create(client, setup)
    assert (bill["repeat_day"], bill["repeat_next_date"]) == (None, None)


def test_last_day_from_31_jan_is_28_feb(client, setup, today):
    bill = _create(client, setup, on="2027-01-31", repeat={"day": LAST_DAY})
    assert bill["repeat_next_date"] == "2027-02-28"


@pytest.mark.parametrize("repeat,message", [
    ({"day": 0}, invoice_repeat.BAD_DAY),
    ({"day": 29}, invoice_repeat.BAD_DAY),
    ({"day": 30}, invoice_repeat.BAD_DAY),
    ({"day": 1, "until": "2026-10-31"}, invoice_repeat.UNTIL_BEFORE_BILL),
])
def test_a_bad_day_or_stop_date_is_a_400_with_the_fields_message(client, setup, today, repeat, message):
    res = client.post("/api/invoices/", json=_payload(setup["ledger"], setup["product"], repeat=repeat))
    assert res.status_code == 400, res.text
    assert res.json()["detail"] == message


def test_a_stop_date_on_the_bill_date_is_allowed(client, setup, today):
    bill = _create(client, setup, repeat={"day": 1, "until": "2026-11-01"})
    # The first repeat, 1 Dec, is already after the stop date: the series has ended.
    assert bill["repeat_next_date"] is None


def test_a_purchase_bill_cannot_repeat(client, setup, today):
    res = client.post("/api/invoices/", json=_payload(
        setup["ledger"], setup["product"], repeat={"day": 1}, voucher_type="purchase",
        supplier_invoice_number="S-1",
    ))
    assert res.status_code == 400, res.text
    assert res.json()["detail"] == invoice_repeat.NOT_SALES


def test_a_bill_with_a_serial_tracked_line_cannot_repeat(client, db_session, setup, today):
    db_session.query(Product).filter_by(id=setup["product"]).update({"track_serials": True})
    db_session.commit()
    invoices_before = db_session.query(Invoice).count()

    res = client.post("/api/invoices/", json=_payload(setup["ledger"], setup["product"], repeat={"day": 1}))

    assert res.status_code == 400, res.text
    assert res.json()["detail"] == invoice_repeat.SERIAL_ITEMS
    assert db_session.query(Invoice).count() == invoices_before


# --- the due list ---------------------------------------------------------------


def test_due_list_shows_the_bill_on_its_day_and_not_before(client, setup, today):
    bill = _create(client, setup, repeat={"day": 1})

    today.set(date(2026, 11, 30))
    assert _due_ids(client) == []

    today.set(date(2026, 12, 1))
    due = _due(client)
    assert due["as_of_date"] == "2026-12-01"
    [row] = due["items"]
    assert row["id"] == bill["id"]
    assert row["invoice_number"] == bill["invoice_number"]
    assert row["ledger_name"] == "Mehta Associates"
    assert row["total_amount"] == pytest.approx(17700)
    assert (row["repeat_day"], row["repeat_next_date"]) == (1, "2026-12-01")


def test_due_list_is_oldest_due_first(client, setup, today):
    later = _create(client, setup, repeat={"day": 5})
    earlier = _create(client, setup, repeat={"day": 1})
    today.set(date(2026, 12, 10))
    assert _due_ids(client) == [earlier["id"], later["id"]]


def test_due_list_ignores_the_financial_year(client, setup, today):
    """The card is not the feed: an old bill in another year still shows when due."""
    old = _create(client, setup, on="2025-03-10", repeat={"day": 10})
    today.set(date(2026, 12, 1))
    assert old["id"] in _due_ids(client)


# --- making the next bill -------------------------------------------------------


def test_creating_from_a_due_bill_moves_the_repeat_to_the_new_bill(client, db_session, setup, today):
    source = _create(client, setup, repeat={"day": 1})
    today.set(date(2026, 12, 1))
    stock_before = db_session.query(Inventory).filter_by(product_id=setup["product"]).one().quantity

    new = _create(
        client, setup, on="2026-12-01", repeat={"day": 1}, repeat_from_invoice_id=source["id"],
    )

    assert new["id"] != source["id"]
    assert new["invoice_number"] != source["invoice_number"]
    assert (new["repeat_day"], new["repeat_next_date"]) == (1, "2027-01-01")
    old = client.get(f"/api/invoices/{source['id']}").json()
    assert (old["repeat_day"], old["repeat_until"], old["repeat_next_date"]) == (None, None, None)
    assert _due_ids(client) == []
    # The new bill is an ordinary sale: it moves stock like any other.
    db_session.expire_all()
    stock_after = db_session.query(Inventory).filter_by(product_id=setup["product"]).one().quantity
    assert stock_after == stock_before - Decimal(1)


def test_the_next_date_follows_the_schedule_not_the_day_the_bill_was_made(client, setup, today):
    """Nothing made in December; on 2 Jan the December bill is due, then January's at once."""
    source = _create(client, setup, repeat={"day": 1})
    today.set(date(2027, 1, 2))
    assert _due(client)["items"][0]["repeat_next_date"] == "2026-12-01"

    december = _create(
        client, setup, on="2027-01-02", repeat={"day": 1}, repeat_from_invoice_id=source["id"],
    )

    assert december["repeat_next_date"] == "2027-01-01"
    [row] = _due(client)["items"]
    assert (row["id"], row["repeat_next_date"]) == (december["id"], "2027-01-01")


def test_a_changed_day_in_the_composer_applies_from_the_next_month(client, setup, today):
    source = _create(client, setup, repeat={"day": 1})
    today.set(date(2026, 12, 1))
    new = _create(
        client, setup, on="2026-12-01", repeat={"day": LAST_DAY}, repeat_from_invoice_id=source["id"],
    )
    assert new["repeat_next_date"] == "2027-01-31"


def test_unticking_the_repeat_makes_the_bill_and_ends_the_series(client, setup, today):
    source = _create(client, setup, repeat={"day": 1})
    today.set(date(2026, 12, 1))
    new = _create(client, setup, on="2026-12-01", repeat_from_invoice_id=source["id"])
    assert new["repeat_next_date"] is None
    assert client.get(f"/api/invoices/{source['id']}").json()["repeat_next_date"] is None
    assert _due_ids(client) == []


def test_the_second_save_of_one_create_bill_is_a_409_and_makes_nothing(client, db_session, setup, today):
    source = _create(client, setup, repeat={"day": 1})
    today.set(date(2026, 12, 1))
    body = _payload(
        setup["ledger"], setup["product"], on="2026-12-01", repeat={"day": 1},
        repeat_from_invoice_id=source["id"],
    )
    first = client.post("/api/invoices/", json=body)
    assert first.status_code == 200, first.text
    invoices_before = db_session.query(Invoice).count()
    stock_before = db_session.query(Inventory).filter_by(product_id=setup["product"]).one().quantity

    second = client.post("/api/invoices/", json=body)

    assert second.status_code == 409, second.text
    assert second.json()["detail"] == (
        f"This month’s bill was already made from {source['invoice_number']}. Open Invoice Feed to see it."
    )
    db_session.expire_all()
    assert db_session.query(Invoice).count() == invoices_before
    assert db_session.query(Inventory).filter_by(product_id=setup["product"]).one().quantity == stock_before
    # The series still lives on the first tab's bill.
    assert client.get(f"/api/invoices/{first.json()['id']}").json()["repeat_next_date"] == "2027-01-01"


def test_stop_after_31_dec_ends_the_series_with_the_december_bill(client, setup, today):
    source = _create(client, setup, repeat={"day": 1, "until": "2026-12-31"})
    assert source["repeat_next_date"] == "2026-12-01"
    today.set(date(2026, 12, 1))

    december = _create(
        client, setup, on="2026-12-01", repeat={"day": 1, "until": "2026-12-31"},
        repeat_from_invoice_id=source["id"],
    )

    assert (december["repeat_day"], december["repeat_until"], december["repeat_next_date"]) == (None, None, None)
    assert _due_ids(client) == []


def test_a_late_bill_may_keep_a_stop_date_before_its_own_date(client, setup, today):
    """The December bill made on 2 Jan is still December's: its stop date is checked against 1 Dec."""
    source = _create(client, setup, repeat={"day": 1, "until": "2026-12-31"})
    today.set(date(2027, 1, 2))
    december = _create(
        client, setup, on="2027-01-02", repeat={"day": 1, "until": "2026-12-31"},
        repeat_from_invoice_id=source["id"],
    )
    assert december["repeat_next_date"] is None


def test_creating_from_a_bill_that_does_not_repeat_is_a_409(client, setup, today):
    plain = _create(client, setup)
    res = client.post("/api/invoices/", json=_payload(
        setup["ledger"], setup["product"], repeat={"day": 1}, repeat_from_invoice_id=plain["id"],
    ))
    assert res.status_code == 409, res.text


# --- skip and stop --------------------------------------------------------------


def test_skip_moves_the_next_date_one_month(client, setup, today):
    bill = _create(client, setup, repeat={"day": 1})
    today.set(date(2026, 12, 1))

    res = client.post(f"/api/invoices/{bill['id']}/repeat/skip")

    assert res.status_code == 200, res.text
    assert res.json()["repeat_next_date"] == "2027-01-01"
    assert _due_ids(client) == []


def test_skipping_past_the_stop_date_ends_the_series(client, setup, today):
    bill = _create(client, setup, repeat={"day": 1, "until": "2026-12-31"})
    today.set(date(2026, 12, 1))
    res = client.post(f"/api/invoices/{bill['id']}/repeat/skip")
    assert res.status_code == 200, res.text
    assert res.json()["repeat_next_date"] is None


def test_stop_ends_the_series(client, setup, today):
    bill = _create(client, setup, repeat={"day": 1})
    today.set(date(2026, 12, 1))

    res = client.post(f"/api/invoices/{bill['id']}/repeat/stop")

    assert res.status_code == 200, res.text
    assert (res.json()["repeat_day"], res.json()["repeat_next_date"]) == (None, None)
    assert _due_ids(client) == []
    assert client.get(f"/api/invoices/{bill['id']}").json()["repeat_next_date"] is None


def test_skip_or_stop_on_a_bill_that_does_not_repeat_is_a_409(client, setup, today):
    bill = _create(client, setup)
    assert client.post(f"/api/invoices/{bill['id']}/repeat/skip").status_code == 409
    assert client.post(f"/api/invoices/{bill['id']}/repeat/stop").status_code == 409


# --- cancel ---------------------------------------------------------------------


def test_cancelling_the_bill_ends_the_series(client, setup, today):
    bill = _create(client, setup, repeat={"day": 1})
    today.set(date(2026, 12, 1))

    assert client.delete(f"/api/invoices/{bill['id']}").status_code == 200
    assert _due_ids(client) == []
    assert client.get(f"/api/invoices/{bill['id']}").json()["repeat_next_date"] is None
    # Restoring brings the bill back, not the series.
    assert client.post(f"/api/invoices/{bill['id']}/restore").status_code == 200
    assert _due_ids(client) == []


def test_a_cancelled_bill_is_never_listed(client, db_session, setup, today):
    """Even with the fields somehow still set, the list asks for active bills only."""
    bill = _create(client, setup, repeat={"day": 1})
    db_session.query(Invoice).filter_by(id=bill["id"]).update({"status": "cancelled"})
    db_session.commit()
    today.set(date(2026, 12, 1))
    assert _due_ids(client) == []


# --- edit -----------------------------------------------------------------------


def _put(client, setup, invoice_id: int, **kwargs):
    return client.put(f"/api/invoices/{invoice_id}", json=_payload(setup["ledger"], setup["product"], **kwargs))


def test_an_edit_turns_the_repeat_on_and_off(client, setup, today):
    bill = _create(client, setup)

    on = _put(client, setup, bill["id"], repeat={"day": 1})
    assert on.status_code == 200, on.text
    assert on.json()["repeat_next_date"] == "2026-12-01"

    off = client.put(
        f"/api/invoices/{bill['id']}",
        json={**_payload(setup["ledger"], setup["product"]), "repeat": None},
    )
    assert off.status_code == 200, off.text
    assert off.json()["repeat_next_date"] is None


def test_an_edit_that_leaves_repeat_out_keeps_it(client, setup, today):
    bill = _create(client, setup, repeat={"day": 1})
    res = _put(client, setup, bill["id"], reference_notes="PO 12")
    assert res.status_code == 200, res.text
    assert res.json()["repeat_next_date"] == "2026-12-01"


def test_an_edit_that_changes_the_day_keeps_the_month(client, setup, today):
    bill = _create(client, setup, repeat={"day": 1})  # next 1 Dec; today 30 Nov
    res = _put(client, setup, bill["id"], repeat={"day": 15})
    assert res.status_code == 200, res.text
    assert res.json()["repeat_next_date"] == "2026-12-15"


def test_an_edit_to_a_day_already_passed_keeps_the_month_and_is_due(client, setup, today):
    bill = _create(client, setup, on="2026-11-20", repeat={"day": 20})  # next 20 Dec
    today.set(date(2026, 12, 10))
    res = _put(client, setup, bill["id"], on="2026-11-20", repeat={"day": 5})
    assert res.status_code == 200, res.text
    assert res.json()["repeat_next_date"] == "2026-12-05"
    assert bill["id"] in _due_ids(client)


@pytest.mark.parametrize("new_day, expected, due", [
    (1, "2026-12-01", True),    # already passed on 2 Dec: due now, December is not skipped
    (20, "2026-12-20", False),  # still ahead: same month
])
def test_a_day_change_never_skips_a_month(client, setup, today, new_day, expected, due):
    bill = _create(client, setup, on="2026-11-15", repeat={"day": 15})  # next 15 Dec
    today.set(date(2026, 12, 2))
    res = _put(client, setup, bill["id"], on="2026-11-15", repeat={"day": new_day})
    assert res.status_code == 200, res.text
    assert res.json()["repeat_next_date"] == expected
    assert (bill["id"] in _due_ids(client)) is due


def test_an_edit_with_a_stop_date_before_the_bill_is_a_400(client, setup, today):
    bill = _create(client, setup, repeat={"day": 1})
    res = _put(client, setup, bill["id"], repeat={"day": 1, "until": "2026-10-01"})
    assert res.status_code == 400, res.text
    assert res.json()["detail"] == invoice_repeat.UNTIL_BEFORE_BILL


# --- company scoping ------------------------------------------------------------


@pytest.fixture
def other_company_bill(client, db_session, setup):
    """A due repeating bill in a company the signed-in user is not working in."""
    other = CompanyProfile(name="Other Co", address="2 Side St")
    db_session.add(other)
    db_session.flush()
    invoice = Invoice(
        company_id=other.id, invoice_number="OTHER-001", voucher_type="sales", status="active",
        created_by=1, total_amount=100, ledger_name="Someone Else",
        invoice_date=datetime(2026, 11, 1), repeat_day=1, repeat_next_date=date(2026, 12, 1),
    )
    db_session.add(invoice)
    db_session.commit()
    return invoice.id


def test_another_companys_due_bill_is_not_listed_or_reachable(client, setup, today, other_company_bill):
    today.set(date(2026, 12, 1))
    assert other_company_bill not in _due_ids(client)
    assert client.post(f"/api/invoices/{other_company_bill}/repeat/skip").status_code == 404
    assert client.post(f"/api/invoices/{other_company_bill}/repeat/stop").status_code == 404
    res = client.post("/api/invoices/", json=_payload(
        setup["ledger"], setup["product"], on="2026-12-01", repeat={"day": 1},
        repeat_from_invoice_id=other_company_bill,
    ))
    assert res.status_code == 404, res.text
