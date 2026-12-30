"""A ledger statement says which bills are paid and what each payment was for (#1943)."""

import csv
from datetime import datetime
from io import BytesIO, StringIO

import pytest
from pypdf import PdfReader

from src.models.buyer import Buyer
from src.models.company import CompanyProfile
from src.models.invoice import Invoice
from src.models.payment import Payment, PaymentInvoiceAllocation
from src.models.user import User, UserRole

PERIOD = {"from_date": "2026-12-01", "to_date": "2026-12-31"}


def _bill(number: str, amount: float, when: datetime, *, supplier_number=None, voucher_type="purchase", ledger_id=1) -> Invoice:
    return Invoice(
        invoice_number=number,
        supplier_invoice_number=supplier_number,
        company_id=1,
        ledger_id=ledger_id,
        ledger_name="Shree Ganesh Traders",
        ledger_address="Market Yard, Pune",
        ledger_phone="9000000003",
        company_name="Respawn Pvt Ltd",
        company_address="1 Billing Street",
        company_currency_code="INR",
        voucher_type=voucher_type,
        status="active",
        created_by=1,
        taxable_amount=amount,
        total_tax_amount=0,
        cgst_amount=0,
        sgst_amount=0,
        igst_amount=0,
        total_amount=amount,
        invoice_date=when,
    )


def _payment(number: str, when: datetime, allocations: dict[Invoice, float], *, voucher_type="payment") -> Payment:
    return Payment(
        company_id=1,
        ledger_id=1,
        voucher_type=voucher_type,
        amount=sum(allocations.values()),
        date=when,
        payment_number=number,
        mode="upi",
        created_by=1,
        status="active",
        invoice_allocations=[
            PaymentInvoiceAllocation(invoice_id=bill.id, allocated_amount=amount) for bill, amount in allocations.items()
        ],
    )


@pytest.fixture
def supplier(db_session):
    """The issue's supplier: one bill paid, one part paid, one unpaid with no supplier number."""
    db_session.add_all([
        User(id=1, email="test@example.com", full_name="Test Admin", hashed_password="test-hash", role=UserRole.admin),
        CompanyProfile(
            id=1, name="Respawn Pvt Ltd", address="1 Billing Street", gst="", phone_number="9999999999",
            currency_code="INR", email="accounts@example.com", website="", bank_name="", branch_name="",
            account_name="", account_number="", ifsc_code="",
        ),
        Buyer(id=1, company_id=1, name="Shree Ganesh Traders", address="Market Yard, Pune", phone_number="9000000003"),
    ])
    db_session.flush()
    paid = _bill("PINV-2026-001", 8400, datetime(2026, 12, 1), supplier_number="SGT/241")
    part = _bill("PINV-2026-002", 6720, datetime(2026, 12, 5), supplier_number=" SGT/256 ")
    unpaid = _bill("PINV-2026-003", 3360, datetime(2026, 12, 12), supplier_number="  ")
    db_session.add_all([paid, part, unpaid])
    db_session.flush()
    # One payment over both bills.
    db_session.add(_payment("PAY-2026-001", datetime(2026, 12, 20), {paid: 8400, part: 4000}))
    db_session.commit()


def _entries(client, **params) -> dict[str, dict]:
    response = client.get("/api/ledgers/1/statement", params={**PERIOD, **params})
    assert response.status_code == 200, response.text
    return {entry["reference_number"]: entry for entry in response.json()["entries"]}


def test_bills_carry_the_supplier_number_status_and_amount_left(client, supplier):
    entries = _entries(client)

    assert {
        number: (entry["supplier_invoice_number"], entry["payment_status"], entry["remaining_amount"], entry["particulars"])
        for number, entry in entries.items()
        if entry["entry_type"] == "invoice"
    } == {
        "PINV-2026-001": ("SGT/241", "paid", 0.0, "Purchase bill"),
        "PINV-2026-002": ("SGT/256", "partial", 2720.0, "Purchase bill"),
        # A blank supplier number is no number.
        "PINV-2026-003": (None, "unpaid", 3360.0, "Purchase bill"),
    }


def test_a_payment_carries_its_bills_and_no_status_of_its_own(client, supplier):
    payment = _entries(client)["PAY-2026-001"]

    assert payment["payment_status"] is None
    assert payment["remaining_amount"] is None
    assert [
        (a["invoice_number"], a["supplier_invoice_number"], a["payment_status"]) for a in payment["invoice_allocations"]
    ] == [("PINV-2026-001", "SGT/241", "paid"), ("PINV-2026-002", "SGT/256", "partial")]


def test_the_mark_is_as_of_today_not_the_end_of_the_period(client, supplier):
    # The payment is after this period, but the bill still reads Paid.
    entries = _entries(client, to_date="2026-12-10")

    assert "PAY-2026-001" not in entries
    assert entries["PINV-2026-001"]["payment_status"] == "paid"


def test_a_payment_for_a_bill_outside_the_period_still_names_it(client, supplier):
    entries = _entries(client, from_date="2026-12-15")

    assert list(entries) == ["PAY-2026-001"]
    assert [a["payment_status"] for a in entries["PAY-2026-001"]["invoice_allocations"]] == ["paid", "partial"]


def test_a_sales_invoice_gets_the_same_marks_and_no_supplier_number(client, db_session, supplier):
    sale = _bill("INV-2026-001", 1000, datetime(2026, 12, 2), supplier_number="STRAY", voucher_type="sales")
    db_session.add(sale)
    db_session.flush()
    db_session.add(_payment("RCPT-2026-001", datetime(2026, 12, 3), {sale: 400}, voucher_type="receipt"))
    db_session.commit()

    entry = _entries(client)["INV-2026-001"]

    assert entry["particulars"] == "Sales invoice"
    assert (entry["supplier_invoice_number"], entry["payment_status"], entry["remaining_amount"]) == (None, "partial", 600.0)


def test_csv_adds_the_new_columns_at_the_end(client, supplier):
    response = client.get("/api/ledgers/1/statement/csv", params=PERIOD)
    rows = list(csv.reader(StringIO(response.content.decode("utf-8-sig"))))

    assert rows[0][8:] == ["Supplier bill no.", "Status", "Amount left", "Against bills"]
    assert {row[2]: (row[3], *row[8:]) for row in rows[2:-2]} == {
        "PINV-2026-001": ("Purchase bill · Paid", "SGT/241", "Paid", "0.00", ""),
        "PINV-2026-002": ("Purchase bill · Part paid, ₹2,720.00 left", "SGT/256", "Part paid", "2720.00", ""),
        "PINV-2026-003": ("Purchase bill · Unpaid", "", "Unpaid", "3360.00", ""),
        "PAY-2026-001": (
            "Payment (upi) · for SGT/241 ₹8,400.00, SGT/256 ₹4,000.00", "", "", "", "SGT/241; SGT/256",
        ),
    }


def test_csv_escapes_a_supplier_number_that_looks_like_a_formula(client, db_session, supplier):
    bill = _bill("PINV-2026-004", 100, datetime(2026, 12, 22), supplier_number="=1+1")
    db_session.add(bill)
    db_session.flush()
    db_session.add(_payment("PAY-2026-002", datetime(2026, 12, 23), {bill: 100}))
    db_session.commit()

    response = client.get("/api/ledgers/1/statement/csv", params=PERIOD)
    by_number = {row[2]: row for row in csv.reader(StringIO(response.content.decode("utf-8-sig"))) if row}

    assert by_number["PINV-2026-004"][8] == "'=1+1"
    assert by_number["PAY-2026-002"][11] == "'=1+1"


def test_pdf_prints_the_marks_the_bills_and_the_note(client, supplier):
    response = client.get("/api/ledgers/1/statement/pdf", params=PERIOD)

    assert response.status_code == 200, response.text
    text = " ".join(" ".join(page.extract_text() for page in PdfReader(BytesIO(response.content)).pages).split())
    assert "Purchase bill · Paid" in text
    assert "Part paid, ₹2,720.00 left" in text
    assert "Purchase bill · Unpaid" in text
    assert "for SGT/241 ₹8,400.00, SGT/256 ₹4,000.00" in text
    assert "Paid / Unpaid as on" in text
    # Only in the two headings, not on every line.
    assert text.count("Shree Ganesh Traders") == 3
