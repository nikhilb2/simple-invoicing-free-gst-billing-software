"""The ``ledger_id`` filter on the invoice list (#1463).

The composer asks for one customer's newest sales bill
(``voucher_type=sales&ledger_id=<id>&page_size=1``) to start the next bill for
a customer with no GSTIN at the place of supply of their last one. These tests
pin what that question returns: only that customer's bills, newest first,
sales only when asked, never a cancelled bill, and never another company's.
"""

import pytest
from fastapi import Depends
from sqlalchemy.orm import Session

from app_main import app
from src.api.deps import get_current_user
from src.db.session import get_db
from src.models.global_settings import GlobalSettings
from src.models.user import User, UserRole

SAMPLE_GSTIN = "27ABCDE1234F1Z0"


def _headers(company_id: int) -> dict[str, str]:
    return {"X-Company-Id": str(company_id)}


def _persistent_current_user(db: Session = Depends(get_db)) -> User:
    """A DB-backed user, needed because creating a company writes back to it."""
    user = db.query(User).filter(User.email == "test@example.com").first()
    if user is None:
        user = User(
            email="test@example.com",
            full_name="Test Admin",
            hashed_password="test-hash",
            role=UserRole.admin,
        )
        db.add(user)
        db.commit()
        db.refresh(user)
    return user


@pytest.fixture
def company_user(db_session):
    """A persistent user with room for two companies."""
    settings_row = db_session.query(GlobalSettings).filter(GlobalSettings.id == 1).first()
    if settings_row is None:
        settings_row = GlobalSettings(id=1, max_companies=10)
        db_session.add(settings_row)
    else:
        settings_row.max_companies = 10
    db_session.commit()

    previous = app.dependency_overrides.get(get_current_user)
    app.dependency_overrides[get_current_user] = _persistent_current_user
    yield
    if previous is None:
        app.dependency_overrides.pop(get_current_user, None)
    else:
        app.dependency_overrides[get_current_user] = previous


def _create_company(client, name: str) -> int:
    response = client.post("/api/company/companies", json={
        "name": name,
        "address": "",
        "gst": SAMPLE_GSTIN,
        "phone_number": "",
        "currency_code": "INR",
        "email": "",
        "website": "",
        "bank_name": "",
        "branch_name": "",
        "account_name": "",
        "account_number": "",
        "ifsc_code": "",
    })
    assert response.status_code == 200, response.text
    return response.json()["id"]


def _create_ledger(client, company_id: int, name: str) -> int:
    """A customer with no GSTIN, so nothing on file says which state they are in."""
    response = client.post("/api/ledgers/", headers=_headers(company_id), json={
        "name": name,
        "address": "",
        "gst": "",
        "phone_number": "",
        "email": "",
        "website": "",
        "bank_name": "",
        "branch_name": "",
        "account_name": "",
        "account_number": "",
        "ifsc_code": "",
    })
    assert response.status_code == 200, response.text
    return response.json()["id"]


def _create_product(client, company_id: int, sku: str) -> int:
    response = client.post("/api/products/", headers=_headers(company_id), json={
        "sku": sku,
        "name": "Notebook A4",
        "description": "",
        "hsn_sac": "4820",
        "price": 40,
        "gst_rate": 18,
        "unit": "Pieces",
        "allow_decimal": False,
        "maintain_inventory": True,
        "initial_quantity": 500,
    })
    assert response.status_code == 200, response.text
    return response.json()["id"]


def _create_invoice(client, company_id: int, ledger_id: int, product_id: int,
                    voucher_type: str = "sales", place_of_supply: str | None = None) -> dict:
    payload = {
        "ledger_id": ledger_id,
        "voucher_type": voucher_type,
        "tax_inclusive": False,
        "apply_round_off": False,
        "items": [{"product_id": product_id, "quantity": 1, "unit_price": 40}],
    }
    if place_of_supply is not None:
        payload["place_of_supply"] = place_of_supply
    response = client.post("/api/invoices/", headers=_headers(company_id), json=payload)
    assert response.status_code == 200, response.text
    return response.json()


def _list(client, company_id: int, **params) -> dict:
    response = client.get("/api/invoices/", headers=_headers(company_id), params=params)
    assert response.status_code == 200, response.text
    return response.json()


def _last_sale(client, company_id: int, ledger_id: int) -> list[dict]:
    """The composer's question, exactly as it sends it."""
    return _list(client, company_id, voucher_type="sales", ledger_id=ledger_id, page_size=1)["items"]


def test_ledger_filter_lists_only_that_customers_bills_newest_first(client, company_user):
    company = _create_company(client, "Lakshmi Traders Test")
    ravi = _create_ledger(client, company, "Ravi Kumar (walk-in)")
    asha = _create_ledger(client, company, "Asha Online")
    product = _create_product(client, company, "NB-A4")

    first = _create_invoice(client, company, ravi, product, place_of_supply="29")
    _create_invoice(client, company, asha, product, place_of_supply="32")
    second = _create_invoice(client, company, ravi, product, place_of_supply="33")

    body = _list(client, company, ledger_id=ravi)
    assert [item["id"] for item in body["items"]] == [second["id"], first["id"]]
    assert body["total"] == 2
    assert {item["ledger_id"] for item in body["items"]} == {ravi}


def test_last_sale_is_the_newest_sales_bill_with_its_place_of_supply(client, company_user):
    company = _create_company(client, "Lakshmi Traders Test")
    ravi = _create_ledger(client, company, "Ravi Kumar (walk-in)")
    asha = _create_ledger(client, company, "Asha Online")
    product = _create_product(client, company, "NB-A4")

    _create_invoice(client, company, ravi, product, place_of_supply="32")
    newest_sale = _create_invoice(client, company, ravi, product, place_of_supply="29")
    # Newer than the sale, but not a sale, or not this customer's.
    _create_invoice(client, company, ravi, product, voucher_type="purchase")
    _create_invoice(client, company, asha, product, place_of_supply="33")

    items = _last_sale(client, company, ravi)
    assert [item["id"] for item in items] == [newest_sale["id"]]
    assert items[0]["place_of_supply"] == "29"
    assert items[0]["voucher_type"] == "sales"


def test_last_sale_skips_a_cancelled_bill(client, company_user):
    company = _create_company(client, "Lakshmi Traders Test")
    ravi = _create_ledger(client, company, "Ravi Kumar (walk-in)")
    product = _create_product(client, company, "NB-A4")

    kept = _create_invoice(client, company, ravi, product, place_of_supply="29")
    cancelled = _create_invoice(client, company, ravi, product, place_of_supply="32")
    response = client.delete(f"/api/invoices/{cancelled['id']}", headers=_headers(company))
    assert response.status_code == 200, response.text

    items = _last_sale(client, company, ravi)
    assert [item["id"] for item in items] == [kept["id"]]
    assert items[0]["place_of_supply"] == "29"


def test_customer_with_no_bills_has_no_last_sale(client, company_user):
    company = _create_company(client, "Lakshmi Traders Test")
    ravi = _create_ledger(client, company, "Ravi Kumar (walk-in)")
    new_customer = _create_ledger(client, company, "Meera New")
    product = _create_product(client, company, "NB-A4")
    _create_invoice(client, company, ravi, product, place_of_supply="29")

    assert _last_sale(client, company, new_customer) == []


def test_ledger_filter_does_not_reach_another_company(client, company_user):
    company_a = _create_company(client, "Company A Test")
    company_b = _create_company(client, "Company B Test")
    ledger_b = _create_ledger(client, company_b, "B Customer")
    product_b = _create_product(client, company_b, "NB-B")
    _create_invoice(client, company_b, ledger_b, product_b, place_of_supply="29")

    # Company B's customer, asked about while company A is active.
    body = _list(client, company_a, ledger_id=ledger_b)
    assert body["items"] == []
    assert body["total"] == 0
    assert len(_last_sale(client, company_b, ledger_b)) == 1


def test_without_ledger_filter_every_customer_is_listed(client, company_user):
    company = _create_company(client, "Lakshmi Traders Test")
    ravi = _create_ledger(client, company, "Ravi Kumar (walk-in)")
    asha = _create_ledger(client, company, "Asha Online")
    product = _create_product(client, company, "NB-A4")
    _create_invoice(client, company, ravi, product, place_of_supply="29")
    _create_invoice(client, company, asha, product, place_of_supply="32")

    assert _list(client, company)["total"] == 2
