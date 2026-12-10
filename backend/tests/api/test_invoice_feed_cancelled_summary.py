"""Invoice Feed summary totals when Show cancelled is enabled (#1668)."""

from datetime import datetime

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from src.api.routes.invoices import list_invoices
from src.db.base import Base
from src.models.buyer import Buyer
from src.models.company import CompanyProfile
from src.models.invoice import Invoice
from src.models.user import User, UserRole


@pytest.fixture
def db_session():
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    Base.metadata.create_all(bind=engine)

    session = SessionLocal()
    try:
        yield session
    finally:
        session.close()
        Base.metadata.drop_all(bind=engine)


def _seed_basics(db_session):
    user = User(
        email="admin@example.com",
        full_name="Admin",
        hashed_password="secret",
        role=UserRole.admin,
    )
    company = CompanyProfile(
        name="Respawn Pvt Ltd",
        address="1 Billing Street",
        gst="29RESP1234N1Z1",
        currency_code="INR",
    )
    ledger = Buyer(
        name="Acme Stores",
        address="42 Market Road",
        gst="29ABCDE1234F1ZW",
        phone_number="9999999999",
        email="ledger@example.com",
    )
    db_session.add_all([user, company, ledger])
    db_session.commit()
    return user, company, ledger


def _add_invoice(
    db_session,
    *,
    user: User,
    company: CompanyProfile,
    ledger: Buyer,
    invoice_number: str,
    voucher_type: str,
    status: str,
    total_amount: float,
):
    invoice = Invoice(
        invoice_number=invoice_number,
        company_id=company.id,
        ledger_id=ledger.id,
        ledger_name=ledger.name,
        ledger_address=ledger.address,
        ledger_gst=ledger.gst,
        ledger_phone=ledger.phone_number,
        company_name=company.name,
        company_address=company.address,
        company_gst=company.gst,
        company_currency_code=company.currency_code,
        voucher_type=voucher_type,
        status=status,
        created_by=user.id,
        taxable_amount=total_amount,
        total_tax_amount=0.0,
        cgst_amount=0.0,
        sgst_amount=0.0,
        igst_amount=0.0,
        total_amount=total_amount,
        invoice_date=datetime(2026, 4, 15, 10, 0, 0),
    )
    db_session.add(invoice)
    db_session.commit()
    return invoice


def _call_list_invoices(db_session, *, user: User, company: CompanyProfile, show_cancelled: bool):
    return list_invoices(
        page=1,
        page_size=20,
        search="",
        show_cancelled=show_cancelled,
        financial_year_id=None,
        product_id=None,
        include_description=False,
        voucher_type=None,
        date_from=None,
        date_to=None,
        ledger_id=None,
        db=db_session,
        _=user,
        active_company=company,
    )


def test_summary_excludes_cancelled_bills_from_sales_and_purchases_when_show_cancelled(db_session):
    user, company, ledger = _seed_basics(db_session)

    _add_invoice(
        db_session,
        user=user,
        company=company,
        ledger=ledger,
        invoice_number="INV-001",
        voucher_type="sales",
        status="active",
        total_amount=236.0,
    )
    _add_invoice(
        db_session,
        user=user,
        company=company,
        ledger=ledger,
        invoice_number="INV-002",
        voucher_type="sales",
        status="cancelled",
        total_amount=236.0,
    )

    sales_only = _call_list_invoices(db_session, user=user, company=company, show_cancelled=True)
    assert sales_only.total == 2
    assert sales_only.summary.debit_total == pytest.approx(236.0)
    assert sales_only.summary.credit_total == pytest.approx(0.0)
    assert sales_only.summary.cancelled_total == pytest.approx(236.0)
    assert sales_only.summary.active_total == pytest.approx(236.0)
    assert sales_only.summary.total_listed == pytest.approx(472.0)
    assert sales_only.summary.others_total == pytest.approx(0.0)
    assert sales_only.summary.credit_total + sales_only.summary.debit_total == pytest.approx(236.0)

    _add_invoice(
        db_session,
        user=user,
        company=company,
        ledger=ledger,
        invoice_number="PUR-001",
        voucher_type="purchase",
        status="active",
        total_amount=500.0,
    )
    _add_invoice(
        db_session,
        user=user,
        company=company,
        ledger=ledger,
        invoice_number="PUR-002",
        voucher_type="purchase",
        status="cancelled",
        total_amount=300.0,
    )

    with_purchases = _call_list_invoices(db_session, user=user, company=company, show_cancelled=True)
    assert with_purchases.total == 4
    assert with_purchases.summary.debit_total == pytest.approx(236.0)
    assert with_purchases.summary.credit_total == pytest.approx(500.0)
    assert with_purchases.summary.cancelled_total == pytest.approx(536.0)
    assert with_purchases.summary.active_total == pytest.approx(736.0)
    assert with_purchases.summary.total_listed == pytest.approx(1272.0)
    assert with_purchases.summary.others_total == pytest.approx(0.0)
    assert with_purchases.summary.credit_total + with_purchases.summary.debit_total == pytest.approx(736.0)

    active_only = _call_list_invoices(db_session, user=user, company=company, show_cancelled=False)
    assert active_only.total == 2
    assert active_only.summary.debit_total == pytest.approx(236.0)
    assert active_only.summary.credit_total == pytest.approx(500.0)
    assert active_only.summary.cancelled_total == pytest.approx(0.0)
    assert active_only.summary.active_total == pytest.approx(736.0)
    assert active_only.summary.total_listed == pytest.approx(736.0)
    assert active_only.summary.others_total == pytest.approx(0.0)
