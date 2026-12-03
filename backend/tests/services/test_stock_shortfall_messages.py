"""Stock refusals name the bill and the item, never a database id (#1309)."""
from decimal import Decimal

import pytest
from fastapi import HTTPException

from src.schemas.invoice import InvoiceCreate, InvoiceItemCreate
from src.models.buyer import Buyer
from src.services.inventory_service import InventoryManager, shortfall_detail
from tests.services.test_inventory_service import (
    add_item,
    make_company,
    make_inventory,
    make_invoice,
    make_product,
)


def _bought_5_sold_4(db):
    company = make_company(db)
    product = make_product(db, company.id, sku="P-1309")
    make_inventory(db, product.id, company.id, quantity=1)  # 5 bought, 4 sold
    bill = make_invoice(db, company.id, voucher_type="purchase")
    bill.invoice_number = "PINV-2026-008"
    add_item(db, bill.id, product.id, quantity=5)
    return company, product, bill


def test_cancelling_a_purchase_bill_names_the_bill_and_the_item(db_session):
    _, product, bill = _bought_5_sold_4(db_session)
    with pytest.raises(HTTPException) as err:
        InventoryManager(db_session).reverse_invoice_inventory(bill)
    assert err.value.status_code == 400
    assert err.value.detail == (
        f"Can't cancel bill PINV-2026-008: it added 5 {product.name}, but stock is now 1 "
        f"because the rest is sold. Add stock for {product.name}, or cancel those sales first."
    )
    assert "invoice" not in err.value.detail


def test_editing_a_purchase_bill_down_names_the_bill_and_the_item(db_session):
    company, product, bill = _bought_5_sold_4(db_session)
    ledger = Buyer(company_id=company.id, name="L", address="A", gst="29AABCU9603R1ZJ", phone_number="11")
    db_session.add(ledger)
    db_session.flush()
    payload = InvoiceCreate(
        ledger_id=ledger.id,
        voucher_type="purchase",
        items=[InvoiceItemCreate(product_id=product.id, quantity=1)],
    )
    with pytest.raises(HTTPException) as err:
        InventoryManager(db_session).apply_invoice_changes(bill, payload, company_id=company.id)
    assert err.value.detail == (
        f"Can't save bill PINV-2026-008: {product.name} would go below zero (1 in stock, "
        f"this change takes out 4). Add stock for {product.name} first, or change the quantity less."
    )


def test_a_bill_without_a_number_reads_as_hash_id(db_session):
    _, product, bill = _bought_5_sold_4(db_session)
    bill.invoice_number = None
    with pytest.raises(HTTPException) as err:
        InventoryManager(db_session).reverse_invoice_inventory(bill)
    assert f"Can't cancel bill #{bill.id}:" in err.value.detail


def test_other_shortfalls_and_returns_use_the_plain_wording():
    assert shortfall_detail(None, None, "Dal", Decimal("2.000"), Decimal("5"), "x") == (
        "Not enough Dal in stock: 2 in stock, 5 needed."
    )
    assert shortfall_detail("return", "CN-7", "Dal", Decimal("2"), Decimal("5"), "x") == (
        "Can't return 5 Dal on credit note CN-7: stock is only 2."
    )
    assert shortfall_detail(None, None, None, Decimal("2"), Decimal("5"), "reversing invoice 9") == (
        "Insufficient inventory while reversing invoice 9"
    )
