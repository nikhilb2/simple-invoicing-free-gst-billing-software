"""The sales person a customer's next bill starts with, kept on the customer (#1815)."""

import pytest

from src.models.buyer import Buyer
from src.models.company import CompanyProfile
from src.models.sales_person import SalesPerson
from src.models.user import UserRole
from src.services.company_access import add_membership
from tests.api import test_tenant_isolation as iso
from tests.api.test_sales_persons import (  # noqa: F401 -- fixtures
    _bill, _body, _edit, _ok, _person, _refused, bill_parts, company, two_shops,
)
from tests.api.test_tenant_isolation import act_as, shared_hosting  # noqa: F401 -- fixtures


@pytest.fixture(autouse=True)
def setting_on(request, db_session):
    """Sales persons switched on, for the single company the plain tests use."""
    if "two_shops" in request.fixturenames:
        return
    request.getfixturevalue("company").enable_sales_persons = True
    db_session.commit()


@pytest.fixture
def xyz(bill_parts):
    return bill_parts


@pytest.fixture
def abc(client, bill_parts):
    other = _ok(client.post("/api/ledgers/", json={
        "name": "ABC Traders", "address": "Pune", "gst": "", "phone_number": "9876543211",
    }))["id"]
    return other, bill_parts[1]


def _remembered(client, parts, **kwargs):
    """The customer's person as both reads give it: the one ledger, and the list the composer loads."""
    ledger = parts[0]
    one = _ok(client.get(f"/api/ledgers/{ledger}", **kwargs))["last_sales_person_id"]
    listed = {row["id"]: row["last_sales_person_id"] for row in _ok(client.get("/api/ledgers/", **kwargs))["items"]}
    assert listed[ledger] == one
    return one


def test_each_customer_keeps_the_person_of_their_last_new_bill(client, xyz, abc):
    a, b = _person(client, "A")["id"], _person(client, "B")["id"]
    assert _remembered(client, xyz) is None

    saved = _ok(_bill(client, xyz, sales_person_id=a))
    # The save's own answer already has it, so the composer needn't wait for a reload.
    assert saved["ledger"]["last_sales_person_id"] == a
    _ok(_bill(client, abc, sales_person_id=b))
    assert (_remembered(client, xyz), _remembered(client, abc)) == (a, b)

    _ok(_bill(client, xyz, sales_person_id=b))
    assert (_remembered(client, xyz), _remembered(client, abc)) == (b, b)


def test_a_bill_saved_with_none_clears_it_and_one_that_says_nothing_does_not(client, xyz):
    a = _person(client, "A")["id"]
    _ok(_bill(client, xyz, sales_person_id=a))

    # The Create invoice window and an API bill leave the field out.
    silent = _ok(_bill(client, xyz))
    assert silent["sales_person_id"] is None
    assert _remembered(client, xyz) == a

    _ok(_bill(client, xyz, sales_person_id=None))
    assert _remembered(client, xyz) is None


def test_editing_cancelling_and_restoring_a_bill_never_change_it(client, xyz):
    a, b = _person(client, "A")["id"], _person(client, "B")["id"]
    bill = _ok(_bill(client, xyz, sales_person_id=a))

    _ok(_edit(client, xyz, bill["id"], sales_person_id=b))
    assert _remembered(client, xyz) == a
    _ok(_edit(client, xyz, bill["id"], sales_person_id=None))
    assert _remembered(client, xyz) == a
    _ok(client.delete(f"/api/invoices/{bill['id']}"))
    assert _remembered(client, xyz) == a
    _ok(client.post(f"/api/invoices/{bill['id']}/restore"))
    assert _remembered(client, xyz) == a


@pytest.mark.parametrize("sent", ["B", None])
def test_the_next_bill_of_a_monthly_repeat_leaves_it_alone(client, xyz, sent):
    people = {"A": _person(client, "A")["id"], "B": _person(client, "B")["id"], None: None}
    # The first bill of the series is an ordinary new bill.
    source = _ok(_bill(client, xyz, sales_person_id=people["A"], repeat={"day": 1}))
    assert _remembered(client, xyz) == people["A"]

    made = _ok(_bill(client, xyz, sales_person_id=people[sent], repeat_from_invoice_id=source["id"]))
    assert made["sales_person_id"] == people[sent]
    assert _remembered(client, xyz) == people["A"]


def test_a_server_side_duplicate_leaves_it_alone(client, xyz):
    a, b = _person(client, "A")["id"], _person(client, "B")["id"]
    old = _ok(_bill(client, xyz, sales_person_id=a))
    none = _ok(_bill(client, xyz))
    _ok(_bill(client, xyz, sales_person_id=b))

    for original in (old, none):
        _ok(client.post(f"/api/invoices/{original['id']}/duplicate"))
        assert _remembered(client, xyz) == b


def _quotation(client, parts):
    ledger, product = parts
    quote = _ok(client.post("/api/quotations/", json={
        "document_type": "quotation", "ledger_id": ledger,
        "items": [{"product_id": product, "quantity": 1, "unit_price": 100}],
    }))
    return f"/api/quotations/{quote['id']}"


def _challan(client, parts):
    ledger, product = parts
    challan = _ok(client.post("/api/delivery-challans/", json={
        "ledger_id": ledger, "purpose": "supply_on_approval",
        "items": [{"product_id": product, "quantity": 1, "unit_price": 100}],
    }))
    return f"/api/delivery-challans/{challan['id']}"


@pytest.mark.parametrize("make", [_quotation, _challan])
def test_a_converted_document_follows_the_same_rule(client, xyz, make):
    a, b = _person(client, "A")["id"], _person(client, "B")["id"]
    _ok(_bill(client, xyz, sales_person_id=a))

    # The draft posted back as it came says nothing of a sales person.
    url = make(client, xyz)
    draft = _ok(client.get(f"{url}/conversion-draft"))["invoice"]
    assert "sales_person_id" not in draft
    _ok(client.post(f"{url}/convert", json=draft))
    assert _remembered(client, xyz) == a

    # The composer sends its box.
    url = make(client, xyz)
    draft = _ok(client.get(f"{url}/conversion-draft"))["invoice"]
    assert _ok(client.post(f"{url}/convert", json={**draft, "sales_person_id": b}))["sales_person_id"] == b
    assert _remembered(client, xyz) == b


def test_nothing_is_stored_while_the_setting_is_off(client, db_session, company, xyz):
    a, b = _person(client, "A")["id"], _person(client, "B")["id"]
    _ok(_bill(client, xyz, sales_person_id=a))
    company.enable_sales_persons = False
    db_session.commit()

    assert _ok(_bill(client, xyz, sales_person_id=b))["sales_person_id"] == b
    _ok(_bill(client, xyz, sales_person_id=None))
    # Switched on again, it starts from what the customer had.
    assert _remembered(client, xyz) == a


def test_a_purchase_bill_leaves_it_alone(client, xyz):
    a = _person(client, "A")["id"]
    _ok(_bill(client, xyz, sales_person_id=a))
    _ok(_bill(client, xyz, voucher_type="purchase", sales_person_id=None))
    assert _remembered(client, xyz) == a


def test_a_refused_bill_changes_nothing(client, db_session, xyz):
    a, imran = _person(client, "A")["id"], _person(client, "Imran")["id"]
    _ok(_bill(client, xyz, sales_person_id=a))
    _ok(client.put(f"/api/sales-persons/{imran}", json={"is_active": False}))
    other = CompanyProfile(name="Other Shop", address="", gst="", phone_number="")
    db_session.add(other)
    db_session.flush()
    theirs = SalesPerson(company_id=other.id, name="Theirs")
    db_session.add(theirs)
    db_session.commit()

    for refused in (imran, theirs.id, 999999):
        _refused(_bill(client, xyz, sales_person_id=refused))
    assert _remembered(client, xyz) == a


def test_editing_the_customer_keeps_it(client, xyz):
    a = _person(client, "A")["id"]
    _ok(_bill(client, xyz, sales_person_id=a))
    updated = _ok(client.put(f"/api/ledgers/{xyz[0]}", json={"name": "Xyz Enterprises", "last_sales_person_id": None}))
    assert updated["last_sales_person_id"] == a
    assert _remembered(client, xyz) == a


def test_a_customer_with_a_person_can_still_be_deleted(client, db_session, xyz):
    """Deleting the person is tested with the migration: these tests' SQLite checks no foreign keys."""
    a = _person(client, "A")["id"]
    _ok(_bill(client, xyz, sales_person_id=a))
    _ok(client.post(f"/api/ledgers/{xyz[0]}/delete-with-entries"))

    # A customer with no entries goes entirely.
    plain = _ok(client.post("/api/ledgers/", json={"name": "Plain"}))["id"]
    db_session.get(Buyer, plain).last_sales_person_id = a
    db_session.commit()
    _ok(client.delete(f"/api/ledgers/{plain}"))
    assert [person["id"] for person in _ok(client.get("/api/sales-persons/"))] == [a]


def test_staff_see_it_and_another_company_never_does(client, db_session, two_shops, act_as):  # noqa: F811
    alice, bob, alpha, beta, parts, alices_person, bobs_person = two_shops
    for shop in (alpha, beta):
        db_session.get(CompanyProfile, shop).enable_sales_persons = True
    staff = iso._user(db_session, "staff@alpha.example")
    add_membership(db_session, staff, db_session.get(CompanyProfile, alpha), UserRole.staff)
    db_session.commit()
    in_alpha = {"headers": iso._headers(alpha)}

    _ok(client.post("/api/invoices/", json=_body(parts, sales_person_id=alices_person["id"]), **in_alpha))
    _refused(client.post("/api/invoices/", json=_body(parts, sales_person_id=bobs_person["id"]), **in_alpha))

    act_as(staff)
    assert _remembered(client, parts, **in_alpha) == alices_person["id"]

    act_as(bob)
    in_beta = {"headers": iso._headers(beta)}
    assert client.get(f"/api/ledgers/{parts[0]}", **in_beta).status_code == 404
    assert _ok(client.get("/api/ledgers/", **in_beta))["items"] == []
