"""#1650: refusing to delete a product says why, how many, and what to do."""
from datetime import date, datetime

import pytest
from fastapi.testclient import TestClient

from app_main import app
from src.core.config import settings
from src.models.bom import BillOfMaterial
from src.models.buyer import Buyer
from src.models.company import CompanyProfile
from src.models.credit_note import CreditNote, CreditNoteItem
from src.models.delivery_challan import DeliveryChallan, DeliveryChallanItem
from src.models.inventory import Inventory
from src.models.invoice import Invoice, InvoiceItem
from src.models.marketplace import MarketplaceListing, MarketplaceOrder, MarketplaceOrderItem, MarketplaceProductLink
from src.models.product import Product
from src.models.product_serial import ProductSerial
from src.models.production_transaction import ProductionTransaction
from src.models.quotation import Quotation, QuotationItem
from src.models.user import User, UserRole

STAY_BILLS = "Products on bills stay, so your old bills and GST returns keep their items."
STAY_CANCELLED = "Products on bills stay, even on cancelled ones, so your old bills and GST returns keep their items."
STAY_QUOTES = "Products on quotations and challans stay, so the old ones keep their items."


class World:
    def __init__(self, db):
        self.db = db
        self.n = 0
        db.add(CompanyProfile(id=1, name="Reasons Co", address=""))
        db.add(CompanyProfile(id=2, name="Other Co", address=""))
        db.add(User(id=1, email="reasons@example.com", full_name="T", hashed_password="x", role=UserRole.admin))
        db.flush()
        self.ledger = Buyer(id=1, company_id=1, name="Customer", address="Pune", phone_number="9999999999")
        self.other_ledger = Buyer(id=2, company_id=2, name="Other Customer", address="Pune", phone_number="9999999999")
        db.add_all([self.ledger, self.other_ledger])
        db.commit()

    def product(self, name="Kaju Katli 250g", company_id=1, **kwargs):
        self.n += 1
        p = Product(company_id=company_id, sku=f"R-{self.n}", name=name, price=10, **kwargs)
        self.db.add(p)
        self.db.flush()
        self.db.add(Inventory(company_id=company_id, product_id=p.id, quantity=5))
        self.db.commit()
        return p

    def invoice(self, product, status="active", voucher_type="sales", company_id=1, lines=1):
        self.n += 1
        inv = Invoice(
            company_id=company_id, invoice_number=f"INV-{self.n}", voucher_type=voucher_type, status=status,
            created_by=1, total_amount=10, invoice_date=datetime(2026, 12, 1),
            ledger_id=1 if company_id == 1 else 2,
        )
        self.db.add(inv)
        self.db.flush()
        for _ in range(lines):
            self.db.add(InvoiceItem(invoice_id=inv.id, product_id=product.id, quantity=1, unit_price=10, line_total=10))
        self.db.commit()
        return inv

    def credit_note(self, product, status="active"):
        self.n += 1
        note = CreditNote(company_id=1, credit_note_number=f"CN-{self.n}", ledger_id=1, created_by=1, status=status)
        self.db.add(note)
        self.db.flush()
        self.db.add(CreditNoteItem(
            credit_note_id=note.id, company_id=1, product_id=product.id, quantity=1, unit_price=10, line_total=10,
        ))
        self.db.commit()

    def quotation(self, product, status="open"):
        self.n += 1
        q = Quotation(
            company_id=1, quotation_number=f"Q-{self.n}", status=status, quotation_date=date(2026, 12, 1),
            ledger_id=1, created_by=1,
        )
        self.db.add(q)
        self.db.flush()
        self.db.add(QuotationItem(quotation_id=q.id, product_id=product.id, quantity=1, unit_price=10, line_total=10))
        self.db.commit()

    def challan(self, product, status="open"):
        self.n += 1
        c = DeliveryChallan(
            company_id=1, challan_number=f"DC-{self.n}", status=status, challan_date=date(2026, 12, 1),
            ledger_id=1, created_by=1,
        )
        self.db.add(c)
        self.db.flush()
        self.db.add(DeliveryChallanItem(challan_id=c.id, product_id=product.id, quantity=1, unit_price=10, line_total=10))
        self.db.commit()


@pytest.fixture
def world(db_session, monkeypatch):
    monkeypatch.setattr(settings, "DEPLOYMENT_MODE", "single_tenant")
    return World(db_session)


def refuse(product):
    response = TestClient(app, raise_server_exceptions=False).delete(f"/api/products/{product.id}")
    assert response.status_code == 400, response.text
    return response.json()["detail"]


def test_two_bills_one_cancelled(world):
    p = world.product()
    world.invoice(p)
    world.invoice(p, status="cancelled")
    detail = refuse(p)
    assert detail == {
        "code": "product_on_bills",
        "message": f'Can\'t delete "Kaju Katli 250g": it is on 2 bills (1 cancelled). {STAY_CANCELLED}',
    }


def test_only_one_cancelled_bill(world):
    p = world.product()
    world.invoice(p, status="cancelled")
    assert refuse(p)["message"] == (
        f'Can\'t delete "Kaju Katli 250g": it is on 1 bill (cancelled). {STAY_CANCELLED}'
    )


def test_bills_that_are_all_active_use_the_plain_sentence(world):
    p = world.product()
    world.invoice(p)
    assert refuse(p)["message"] == f'Can\'t delete "Kaju Katli 250g": it is on 1 bill. {STAY_BILLS}'


def test_a_bill_with_the_product_on_two_lines_counts_once(world):
    p = world.product()
    world.invoice(p, lines=2)
    assert "it is on 1 bill." in refuse(p)["message"]


def test_purchase_bill_is_named_apart(world):
    p = world.product()
    world.invoice(p, voucher_type="purchase")
    detail = refuse(p)
    assert detail["code"] == "product_on_bills"
    assert detail["message"] == f'Can\'t delete "Kaju Katli 250g": it is on 1 purchase bill. {STAY_BILLS}'


def test_everything_in_one_message_in_order(world):
    p = world.product("Gift Box")
    world.invoice(p)
    world.credit_note(p)
    world.invoice(p, voucher_type="purchase")
    for _ in range(3):
        world.quotation(p, status="cancelled")
    world.challan(p)
    assert refuse(p)["message"] == (
        'Can\'t delete "Gift Box": it is on 1 bill, 1 purchase bill, 1 credit note, '
        f"3 quotations (all cancelled) and 1 delivery challan. {STAY_CANCELLED}"
    )


def test_cancelled_credit_note_is_counted_and_named(world):
    p = world.product()
    world.credit_note(p, status="cancelled")
    detail = refuse(p)
    # No bill, so no See the bills code.
    assert detail == f'Can\'t delete "Kaju Katli 250g": it is on 1 credit note (cancelled). {STAY_CANCELLED}'


def test_only_a_quotation_has_no_bills_code_and_its_own_sentence(world):
    p = world.product("Old Sample")
    world.quotation(p)
    assert refuse(p) == f'Can\'t delete "Old Sample": it is on 1 quotation. {STAY_QUOTES}'


@pytest.mark.parametrize("status", ["declined", "expired"])
def test_declined_or_expired_quotation_is_not_cancelled(world, status):
    p = world.product("Old Sample")
    world.quotation(p, status=status)
    assert refuse(p) == f'Can\'t delete "Old Sample": it is on 1 quotation. {STAY_QUOTES}'


def test_cancelled_challan_is_counted_and_named(world):
    p = world.product("Old Sample")
    world.challan(p, status="cancelled")
    world.challan(p)
    assert refuse(p) == (
        f'Can\'t delete "Old Sample": it is on 2 delivery challans (1 cancelled). {STAY_QUOTES}'
    )


def test_another_companys_documents_are_not_counted(world):
    p = world.product()
    other = world.product("Same product elsewhere", company_id=2)
    world.invoice(other, company_id=2)
    world.invoice(p)
    assert "it is on 1 bill." in refuse(p)["message"]


def test_a_product_on_nothing_still_deletes(world):
    p = world.product()
    response = TestClient(app, raise_server_exceptions=False).delete(f"/api/products/{p.id}")
    assert response.status_code == 200


def test_documents_come_before_other_reasons(world):
    p = world.product(track_serials=True)
    world.db.add(ProductSerial(company_id=1, product_id=p.id, serial_number="IMEI-1"))
    world.db.commit()
    world.invoice(p)
    assert refuse(p)["code"] == "product_on_bills"


def test_serial_numbers(world):
    p = world.product("Phone X", track_serials=True)
    world.db.add(ProductSerial(company_id=1, product_id=p.id, serial_number="IMEI-1"))
    world.db.commit()
    assert refuse(p) == (
        'Can\'t delete "Phone X": it has serial numbers (IMEI) on record. '
        "It stays so every unit you bought and sold can be traced."
    )


@pytest.mark.parametrize("kind", ["listing", "link"])
def test_marketplace_listing_or_link(world, kind):
    p = world.product("Mug")
    if kind == "listing":
        world.db.add(MarketplaceListing(company_id=1, product_id=p.id, title="Mug"))
    else:
        world.db.add(MarketplaceProductLink(company_id=1, product_id=p.id, remote_listing_id="r-1"))
    world.db.commit()
    assert refuse(p) == (
        'Can\'t delete "Mug": it is linked to a marketplace listing. '
        "Remove the listing in Marketplace first, then delete it."
    )


def test_marketplace_orders(world):
    p = world.product("Mug")
    order = MarketplaceOrder(company_id=1, side="buy", remote_order_id="o-1", state="posted")
    world.db.add(order)
    world.db.flush()
    world.db.add(MarketplaceOrderItem(order_id=order.id, line_no=1, product_id=p.id, quantity=1, unit_price=10))
    world.db.commit()
    assert refuse(p) == (
        'Can\'t delete "Mug": it is on marketplace orders. It stays because orders stay on record.'
    )


@pytest.mark.parametrize("parents,text", [
    (["Barfi Box"], "Barfi Box"),
    (["Barfi Box", "Mithai Combo"], "Barfi Box and Mithai Combo"),
    (["Barfi Box", "Gift Hamper", "Mithai Combo"], "Barfi Box, Gift Hamper and Mithai Combo"),
])
def test_ingredient(world, parents, text):
    p = world.product("Sugar")
    for name in parents:
        parent = world.product(name, is_producable=True)
        world.db.add(BillOfMaterial(company_id=1, product_id=parent.id, component_product_id=p.id, quantity_required=1))
    world.db.commit()
    assert refuse(p) == (
        f'Can\'t delete "Sugar": it is an ingredient of {text}. '
        "Remove it from their recipes in Produce Items first, then delete it."
    )


def test_production_history(world):
    p = world.product("Barfi Box", is_producable=True)
    world.db.add(ProductionTransaction(company_id=1, product_id=p.id, quantity_produced=1, user_id=1))
    world.db.commit()
    assert refuse(p) == (
        'Can\'t delete "Barfi Box": you have recorded making it in Produce Items. '
        "It stays so your stock history keeps adding up."
    )


def test_invoice_feed_filters_by_product_and_company_and_shows_cancelled(world):
    p = world.product()
    other = world.product("Other")
    keep = world.invoice(p)
    cancelled = world.invoice(p, status="cancelled")
    world.invoice(other)
    foreign = world.product("Kaju elsewhere", company_id=2)
    world.invoice(foreign, company_id=2)
    client = TestClient(app, raise_server_exceptions=False)

    def ids(**params):
        response = client.get("/api/invoices/", params=params)
        assert response.status_code == 200, response.text
        return {row["id"] for row in response.json()["items"]}

    assert ids(product_id=p.id) == {keep.id}
    assert ids(product_id=p.id, show_cancelled="true") == {keep.id, cancelled.id}
    assert ids(product_id=foreign.id, show_cancelled="true") == set()
