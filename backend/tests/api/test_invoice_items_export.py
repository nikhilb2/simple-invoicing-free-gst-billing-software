"""Full invoice details as an Excel file (#1579): GET /api/invoices/export-items.

One row per bill item, sales and purchases on their own sheets. The file is read
back with openpyxl, so what is checked is what Excel opens.
"""

import csv
import io
import time
from collections import defaultdict
from datetime import datetime
from decimal import Decimal

import pytest
from openpyxl import load_workbook

from src.models.company import CompanyProfile
from src.models.invoice import Invoice, InvoiceItem
from src.models.product import Product
from tests.api.legacy_discount import create_invoice_after_gst
from tests.api.quotation_helpers import ok, seed_financial_year
from tests.api.test_tcs_invoices import SCRAP_2025, _section_id, _seed_sections
from tests.api.test_tenant_isolation import act_as, shared_hosting, tenants  # noqa: F401 -- fixtures

URL = "/api/invoices/export-items"
XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"

COMPANY_GSTIN = "27ABCDE1234F1Z0"
OTHER_STATE_GSTIN = "29ABCDE1234F1ZW"
DAY = "2026-12-01"

SALES_HEADINGS = [
    "Invoice Date", "Invoice Number", "Customer Name", "Customer GSTIN", "Item Name", "HSN/SAC",
    "Quantity", "Unit", "Rate", "Discount", "GST Rate (%)", "Taxable Value", "CGST", "SGST", "IGST",
    "Item Total", "Invoice Total", "Adjustment", "Rate Includes GST", "Status",
]
PURCHASE_HEADINGS = [
    "Invoice Date", "Invoice Number", "Supplier Invoice Number", "Supplier Name", "Supplier GSTIN",
    *SALES_HEADINGS[4:],
]
CREDIT_NOTE_HEADINGS = [
    "Credit Note Date", "Credit Note Number", "Original Invoice Number", "Customer Name", "Customer GSTIN",
    "Item Name", "HSN/SAC", "Quantity", "GST Rate (%)", "Taxable Value", "CGST", "SGST", "IGST",
    "Item Total", "Credit Note Total",
]
MONEY_HEADINGS = [
    "Rate", "Discount", "Taxable Value", "CGST", "SGST", "IGST", "Item Total", "Invoice Total", "Adjustment",
]


# ---------------------------------------------------------------------------
# Setup
# ---------------------------------------------------------------------------

def _ledger(client, name, gst=""):
    return ok(client.post("/api/ledgers/", json={
        "name": name, "address": "1 Market Road", "gst": gst, "phone_number": "9000000000",
    }))["id"]


def _product(client, sku, name, *, price, gst_rate, hsn, unit="Pieces", allow_decimal=False):
    return ok(client.post("/api/products/", json={
        "sku": sku, "name": name, "price": price, "gst_rate": gst_rate, "hsn_sac": hsn, "unit": unit,
        "allow_decimal": allow_decimal, "maintain_inventory": False,
    }))["id"]


@pytest.fixture
def shop(client, db_session):
    ok(client.put("/api/company/", json={
        "name": "Kumar Traders & Sons", "address": "1 Market Road", "gst": COMPANY_GSTIN,
        "phone_number": "9876543210", "currency_code": "INR", "email": "", "website": "",
        "bank_name": "", "branch_name": "", "account_name": "", "account_number": "", "ifsc_code": "",
    }))
    fy = seed_financial_year(client)
    _seed_sections(db_session)
    profile = db_session.query(CompanyProfile).first()
    profile.enable_tcs = True
    db_session.commit()
    return {
        "fy": fy,
        "local": _ledger(client, "Sharma Stores", COMPANY_GSTIN),
        "other_state": _ledger(client, "Gupta Wholesale", OTHER_STATE_GSTIN),
        "walk_in": _ledger(client, "Walk-in customer"),
        "rice": _product(client, "RICE", "Basmati Rice 5 kg", price=420, gst_rate=5, hsn="1006", unit="Bag"),
        "milk": _product(client, "MILK", "Milk Powder", price=150, gst_rate=5, hsn="0402", unit="Kg", allow_decimal=True),
        "fan": _product(client, "FAN", "Table Fan 400 mm", price=1850, gst_rate=18, hsn="8414"),
    }


def _bill(client, ledger, lines, *, voucher_type="sales", when=DAY, **extra):
    return ok(client.post("/api/invoices/", json={
        "ledger_id": ledger, "voucher_type": voucher_type, "invoice_date": when, "items": lines, **extra,
    }))


def _line(product, quantity, unit_price, **extra):
    return {"product_id": product, "quantity": quantity, "unit_price": unit_price, **extra}


def _workbook(response):
    assert response.status_code == 200, response.text
    assert response.headers["content-type"] == XLSX
    return load_workbook(io.BytesIO(response.content))


def _rows(worksheet):
    """The data rows as dicts keyed by heading."""
    values = list(worksheet.iter_rows(values_only=True))
    headings = list(values[0])
    return [dict(zip(headings, row)) for row in values[1:]]


def _cells(worksheet):
    """The data rows as dicts of heading -> cell, for types and styles."""
    rows = list(worksheet.iter_rows())
    headings = [cell.value for cell in rows[0]]
    return [dict(zip(headings, row)) for row in rows[1:]]


def _dec(value):
    return Decimal(str(value or 0)).quantize(Decimal("0.01"))


def _by_bill(rows):
    bills = defaultdict(list)
    for row in rows:
        bills[row["Invoice Number"]].append(row)
    return bills


# ---------------------------------------------------------------------------
# Amounts
# ---------------------------------------------------------------------------

def test_intrastate_bill_has_one_row_per_item_with_the_saved_amounts(client, shop):
    bill = _bill(client, shop["local"], [_line(shop["rice"], 10, 420), _line(shop["milk"], 24, 150)])

    workbook = _workbook(client.get(URL))
    assert workbook.sheetnames == ["Sales", "Purchases", "Credit notes"]
    rows = _rows(workbook["Sales"])
    assert len(rows) == 2

    first, second = rows
    assert first["Invoice Date"] == datetime(2026, 12, 1)
    assert first["Invoice Number"] == second["Invoice Number"] == bill["invoice_number"]
    assert first["Customer Name"] == second["Customer Name"] == "Sharma Stores"
    assert first["Customer GSTIN"] == COMPANY_GSTIN
    assert (first["Item Name"], first["HSN/SAC"], first["Quantity"], first["Unit"]) == ("Basmati Rice 5 kg", "1006", 10, "Bag")
    assert (first["Rate"], first["Discount"], first["GST Rate (%)"]) == (420, 0, 5)
    assert (first["Taxable Value"], first["CGST"], first["SGST"], first["IGST"], first["Item Total"]) == (4200, 105, 105, 0, 4410)
    assert (second["Taxable Value"], second["CGST"], second["SGST"], second["Item Total"]) == (3600, 90, 90, 3780)
    # Invoice Total and Adjustment on the bill's first row only.
    assert (first["Invoice Total"], first["Adjustment"]) == (bill["total_amount"], 0)
    assert (second["Invoice Total"], second["Adjustment"]) == (None, None)
    assert first["Rate Includes GST"] == "No" and first["Status"] == "Active"


def test_interstate_bill_is_igst_only(client, shop):
    _bill(client, shop["other_state"], [_line(shop["fan"], 4, 1850)])

    (row,) = _rows(_workbook(client.get(URL))["Sales"])
    assert (row["Taxable Value"], row["CGST"], row["SGST"], row["IGST"], row["Item Total"]) == (7400, 0, 0, 1332, 8732)
    assert row["Customer GSTIN"] == OTHER_STATE_GSTIN


def test_gst_inclusive_bill_keeps_the_typed_rate_and_the_saved_split(client, shop):
    bill = _bill(client, shop["local"], [_line(shop["fan"], 1, 1180)], tax_inclusive=True)
    saved = bill["items"][0]

    (row,) = _rows(_workbook(client.get(URL))["Sales"])
    assert row["Rate"] == 1180  # as typed, GST included
    assert row["Rate Includes GST"] == "Yes"
    assert (row["Taxable Value"], row["CGST"], row["SGST"]) == (saved["taxable_amount"], saved["cgst_amount"], saved["sgst_amount"])
    assert row["Item Total"] == saved["line_total"] == 1180
    # Not Quantity x Rate again.
    assert row["Taxable Value"] == 1000


def test_item_and_bill_discounts_are_the_rupees_off_each_item_before_gst(client, shop):
    bill = _bill(
        client, shop["local"],
        [
            _line(shop["rice"], 10, 420, discount_type="percentage", discount_value=10),  # 420 off
            _line(shop["milk"], 2, 150, discount_type="net", discount_value=50),  # 50 off
            _line(shop["fan"], 1, 1850),
        ],
        discount_type="net", discount_value=100,  # the bill's 100, shared over the items before GST
    )
    items = {item["product_id"]: item for item in bill["items"]}

    rows = _rows(_workbook(client.get(URL))["Sales"])
    by_name = {row["Item Name"]: row for row in rows}
    shares = {pid: _dec(items[pid]["bill_discount_amount"]) for pid in items}
    assert sum(shares.values()) == Decimal("100.00")
    assert _dec(by_name["Basmati Rice 5 kg"]["Discount"]) == Decimal("420.00") + shares[shop["rice"]]
    assert _dec(by_name["Milk Powder"]["Discount"]) == Decimal("50.00") + shares[shop["milk"]]
    assert _dec(by_name["Table Fan 400 mm"]["Discount"]) == shares[shop["fan"]]
    for pid, name in ((shop["rice"], "Basmati Rice 5 kg"), (shop["milk"], "Milk Powder"), (shop["fan"], "Table Fan 400 mm")):
        assert by_name[name]["Taxable Value"] == items[pid]["taxable_amount"]
        assert by_name[name]["Item Total"] == items[pid]["line_total"]
    assert sum(_dec(row["Discount"]) for row in rows) == Decimal("570.00")


def test_round_off_tcs_and_an_after_gst_discount_go_in_the_adjustment(client, db_session, shop):
    rounded = _bill(client, shop["walk_in"], [_line(shop["milk"], 3, 150.33)], apply_round_off=True)
    with_tcs = _bill(
        client, shop["local"], [_line(shop["fan"], 1, 100000)],
        tcs_section_id=_section_id(db_session, SCRAP_2025),
    )
    old = create_invoice_after_gst(client, {
        "ledger_id": shop["local"], "voucher_type": "sales", "invoice_date": DAY,
        "items": [_line(shop["rice"], 1, 420)], "discount_type": "net", "discount_value": 41,
    })
    assert with_tcs["tcs_amount"] > 0 and rounded["round_off_amount"] != 0

    bills = _by_bill(_rows(_workbook(client.get(URL))["Sales"]))
    (row,) = bills[rounded["invoice_number"]]
    assert _dec(row["Adjustment"]) == _dec(rounded["round_off_amount"])
    assert row["Customer GSTIN"] is None  # a walk-in customer's GSTIN cell is empty
    (row,) = bills[with_tcs["invoice_number"]]
    assert _dec(row["Adjustment"]) == _dec(with_tcs["tcs_amount"])
    (row,) = bills[old["invoice_number"]]
    assert _dec(row["Adjustment"]) == Decimal("-41.00")
    assert row["Discount"] == 0  # taken after GST: on no item


def test_item_totals_plus_adjustment_equal_the_invoice_total_and_sums_match_the_csv(client, db_session, shop):
    _bill(client, shop["local"], [_line(shop["rice"], 3, 419.99), _line(shop["milk"], 7, 33.33)], apply_round_off=True)
    _bill(client, shop["other_state"], [_line(shop["fan"], 2, 1849.5), _line(shop["rice"], 1, 420)], discount_type="percentage", discount_value=7)
    _bill(client, shop["local"], [_line(shop["fan"], 3, 999)], tax_inclusive=True, apply_round_off=True)
    _bill(client, shop["local"], [_line(shop["fan"], 1, 100000)], tcs_section_id=_section_id(db_session, SCRAP_2025))
    _bill(client, shop["other_state"], [_line(shop["rice"], 20, 380)], voucher_type="purchase", supplier_invoice_number="GW/4471")

    workbook = _workbook(client.get(URL))
    csv_rows = list(csv.DictReader(io.StringIO(client.get("/api/invoices/export").content.decode("utf-8-sig"))))
    csv_by_number = {row["Invoice Number"]: row for row in csv_rows}

    bills = {**_by_bill(_rows(workbook["Sales"])), **_by_bill(_rows(workbook["Purchases"]))}
    assert set(bills) == set(csv_by_number)
    for number, rows in bills.items():
        expected = csv_by_number[number]
        for heading, csv_heading in (("Taxable Value", "Taxable Value"), ("CGST", "CGST"), ("SGST", "SGST"), ("IGST", "IGST")):
            assert sum(_dec(row[heading]) for row in rows) == _dec(expected[csv_heading]), (number, heading)
        total = rows[0]["Invoice Total"]
        assert _dec(total) == _dec(expected["Grand Total"])
        assert sum(_dec(row["Item Total"]) for row in rows) + _dec(rows[0]["Adjustment"]) == _dec(total), number
        assert [row["Invoice Total"] for row in rows[1:]] == [None] * (len(rows) - 1)


# ---------------------------------------------------------------------------
# Which bills and sheets
# ---------------------------------------------------------------------------

def test_purchase_sheet_has_the_supplier_columns(client, shop):
    bill = _bill(client, shop["other_state"], [_line(shop["rice"], 20, 380), _line(shop["milk"], 30, 130)],
                 voucher_type="purchase", supplier_invoice_number="0047/GW")

    workbook = _workbook(client.get(URL))
    assert [cell.value for cell in workbook["Purchases"][1]] == PURCHASE_HEADINGS
    assert _rows(workbook["Sales"]) == []
    rows = _rows(workbook["Purchases"])
    assert len(rows) == 2
    assert rows[0]["Invoice Number"] == bill["invoice_number"]
    assert rows[0]["Supplier Invoice Number"] == rows[1]["Supplier Invoice Number"] == "0047/GW"
    assert rows[0]["Supplier Name"] == "Gupta Wholesale"
    assert rows[0]["Supplier GSTIN"] == OTHER_STATE_GSTIN
    assert rows[0]["IGST"] == 380


def test_a_sheet_the_voucher_type_rules_out_is_left_out(client, shop):
    _bill(client, shop["local"], [_line(shop["rice"], 1, 420)])
    _bill(client, shop["other_state"], [_line(shop["rice"], 1, 380)], voucher_type="purchase")

    assert _workbook(client.get(URL, params={"voucher_type": "sales"})).sheetnames == ["Sales", "Credit notes"]
    purchases = _workbook(client.get(URL, params={"voucher_type": "purchase"}))
    assert purchases.sheetnames == ["Purchases"]
    assert len(_rows(purchases["Purchases"])) == 1
    assert client.get(URL, params={"voucher_type": "receipt"}).status_code == 422


def test_cancelled_bill_only_with_show_cancelled_grey_and_struck_through(client, shop):
    kept = _bill(client, shop["local"], [_line(shop["rice"], 1, 420)])
    cancelled = _bill(client, shop["walk_in"], [_line(shop["rice"], 2, 420), _line(shop["milk"], 1, 150)])
    ok(client.delete(f"/api/invoices/{cancelled['id']}"))

    rows = _rows(_workbook(client.get(URL))["Sales"])
    assert [row["Invoice Number"] for row in rows] == [kept["invoice_number"]]

    sheet = _workbook(client.get(URL, params={"show_cancelled": True}))["Sales"]
    cells = _cells(sheet)
    assert len(cells) == 3
    struck = [row for row in cells if row["Invoice Number"].value == cancelled["invoice_number"]]
    assert [row["Status"].value for row in struck] == ["Cancelled", "Cancelled"]
    # The amounts stay, so the rows still match the bill.
    assert struck[0]["Invoice Total"].value == cancelled["total_amount"]
    for row in struck:
        for cell in row.values():
            assert cell.font.strike, cell.coordinate
            assert cell.font.color.rgb == "FF808080", cell.coordinate
    active = next(row for row in cells if row["Invoice Number"].value == kept["invoice_number"])
    assert active["Status"].value == "Active"
    assert not active["Item Name"].font.strike


def test_filters_match_the_invoice_list(client, shop):
    _bill(client, shop["local"], [_line(shop["rice"], 1, 420)], when="2026-11-30")
    december = _bill(client, shop["local"], [_line(shop["rice"], 1, 420), _line(shop["fan"], 1, 1850)], when="2026-12-03")
    _bill(client, shop["other_state"], [_line(shop["milk"], 1, 150)], when="2026-12-05")

    params = {"date_from": "2026-12-01", "date_to": "2026-12-07"}
    rows = _rows(_workbook(client.get(URL, params=params))["Sales"])
    assert len(rows) == 3

    # A product search matches the bill; all of its items are listed.
    rows = _rows(_workbook(client.get(URL, params={**params, "search": "fan"}))["Sales"])
    assert [row["Invoice Number"] for row in rows] == [december["invoice_number"]] * 2
    assert {row["Item Name"] for row in rows} == {"Basmati Rice 5 kg", "Table Fan 400 mm"}

    rows = _rows(_workbook(client.get(URL, params={"product_id": shop["milk"]}))["Sales"])
    assert [row["Item Name"] for row in rows] == ["Milk Powder"]


def test_oldest_bill_first_items_in_bill_order(client, shop):
    later = _bill(client, shop["local"], [_line(shop["fan"], 1, 1850)], when="2026-12-05")
    earlier = _bill(client, shop["local"], [_line(shop["milk"], 1, 150), _line(shop["rice"], 1, 420)], when="2026-12-02")

    rows = _rows(_workbook(client.get(URL))["Sales"])
    assert [(row["Invoice Number"], row["Item Name"]) for row in rows] == [
        (earlier["invoice_number"], "Milk Powder"),
        (earlier["invoice_number"], "Basmati Rice 5 kg"),
        (later["invoice_number"], "Table Fan 400 mm"),
    ]


def test_only_the_active_companys_bills(client, tenants, act_as):
    act_as(tenants.user_b)
    workbook = _workbook(client.get(URL))
    assert _rows(workbook["Sales"]) == [] and _rows(workbook["Purchases"]) == []
    assert _rows(workbook["Credit notes"]) == []
    # Another tenant's company is not reachable by naming it.
    assert client.get(URL, headers={"X-Company-Id": str(tenants.company_a)}).status_code == 403

    act_as(tenants.user_a)
    rows = _rows(_workbook(client.get(URL))["Sales"])
    assert [row["Invoice Number"] for row in rows] == [tenants.invoice["invoice_number"]]
    assert rows[0]["Customer Name"] == "Alpha Customer"
    notes = _rows(_workbook(client.get(URL))["Credit notes"])
    assert {row["Credit Note Number"] for row in notes} == {tenants.credit_note["credit_note_number"]}
    assert {row["Original Invoice Number"] for row in notes} == {tenants.invoice["invoice_number"]}


# ---------------------------------------------------------------------------
# The file
# ---------------------------------------------------------------------------

def test_empty_period_gives_the_headings_only(client, shop):
    _bill(client, shop["local"], [_line(shop["rice"], 1, 420)], when="2026-12-01")

    response = client.get(URL, params={"date_from": "2027-01-01", "date_to": "2027-01-31"})
    workbook = _workbook(response)
    assert workbook.sheetnames == ["Sales", "Purchases", "Credit notes"]
    assert [cell.value for cell in workbook["Sales"][1]] == SALES_HEADINGS
    assert [cell.value for cell in workbook["Credit notes"][1]] == CREDIT_NOTE_HEADINGS
    assert all(workbook[name].max_row == 1 for name in workbook.sheetnames)
    assert response.headers["content-disposition"] == (
        'attachment; filename="invoice-items_kumar-traders-sons_2027-01-01_2027-01-31.xlsx"'
    )


def test_heading_row_is_bold_frozen_with_a_thick_line_and_set_widths(client, shop):
    _bill(client, shop["local"], [_line(shop["rice"], 1, 420)])

    sheet = _workbook(client.get(URL))["Sales"]
    assert [cell.value for cell in sheet[1]] == SALES_HEADINGS
    assert sheet.freeze_panes == "A2"
    for cell in sheet[1]:
        assert cell.font.b and cell.border.bottom.style == "thick"
    assert sheet.column_dimensions["E"].width >= 20  # Item Name
    (row,) = _cells(sheet)
    assert not any(cell.alignment.wrap_text for cell in row.values())


def test_cells_are_dates_numbers_and_text(client, shop):
    _bill(client, shop["local"], [_line(shop["milk"], 2.5, 150)])

    (row,) = _cells(_workbook(client.get(URL))["Sales"])
    assert row["Invoice Date"].is_date and row["Invoice Date"].number_format == "DD-MM-YYYY"
    for heading in MONEY_HEADINGS:
        assert row[heading].data_type == "n" and row[heading].number_format == "0.00", heading
    assert row["Quantity"].value == 2.5 and row["Quantity"].number_format == "General"
    assert row["GST Rate (%)"].value == 5
    assert row["Discount"].value == 0  # 0.00, not blank
    # A leading zero stays: HSN/SAC, GSTIN and bill numbers are text.
    assert row["HSN/SAC"].value == "0402" and row["HSN/SAC"].data_type == "s"
    assert row["Customer GSTIN"].data_type == "s" and row["Invoice Number"].data_type == "s"


def test_names_starting_with_a_formula_sign_stay_text(client, shop):
    leads = ["=HYPERLINK(\"http://example.com\",\"x\")", "+919876543210", "-Dash Traders", "@Home Stores"]
    for index, name in enumerate(leads):
        ledger = _ledger(client, name)
        product = _product(client, f"F{index}", f"{name} item", price=10, gst_rate=5, hsn="1006")
        _bill(client, ledger, [_line(product, 1, 10)])

    rows = _cells(_workbook(client.get(URL))["Sales"])
    assert sorted(row["Customer Name"].value for row in rows) == sorted(leads)
    for row in rows:
        for heading in ("Customer Name", "Item Name"):
            cell = row[heading]
            assert cell.data_type == "s", (heading, cell.value)
            assert cell.data_type != "f"
            assert cell.quotePrefix, (heading, cell.value)


def test_filename_names_the_company_and_period(client, shop):
    _bill(client, shop["local"], [_line(shop["rice"], 1, 420)], when="2026-12-03")
    _bill(client, shop["local"], [_line(shop["rice"], 1, 420)], when="2026-12-05")

    def filename(**params):
        disposition = client.get(URL, params=params).headers["content-disposition"]
        return disposition.split('filename="')[1].rstrip('"')

    assert filename(date_from="2026-12-01", date_to="2026-12-07") == "invoice-items_kumar-traders-sons_2026-12-01_2026-12-07.xlsx"
    # No dates: the dates the bills cover.
    assert filename() == "invoice-items_kumar-traders-sons_2026-12-03_2026-12-05.xlsx"
    # The financial year the list is limited to.
    fy = shop["fy"]
    assert filename(financial_year_id=fy["id"]) == (
        f"invoice-items_kumar-traders-sons_{fy['start_date']}_{fy['end_date']}.xlsx"
    )


def test_content_disposition_is_readable_by_the_app():
    from app_main import app

    cors = next(m for m in app.user_middleware if m.cls.__name__ == "CORSMiddleware")
    assert "Content-Disposition" in cors.kwargs["expose_headers"]


def test_five_thousand_item_rows_download_quickly(client, db_session):
    """250 bills of 20 items each, written straight to the database."""
    assert client.get("/api/company/").status_code == 200
    company = db_session.query(CompanyProfile).first()
    product = Product(sku="BULK", name="Bulk item", price=100, gst_rate=18, hsn_sac="0402", unit="Box", company_id=company.id)
    db_session.add(product)
    db_session.flush()
    for bill in range(250):
        invoice = Invoice(
            invoice_number=f"BULK-{bill:04d}", company_id=company.id, ledger_name=f"Customer {bill}",
            ledger_gst=COMPANY_GSTIN, voucher_type="sales", status="active", created_by=1,
            taxable_amount=2000, total_tax_amount=360, cgst_amount=180, sgst_amount=180, igst_amount=0,
            total_amount=2360, invoice_date=datetime(2026, 12, 1 + bill % 28),
        )
        invoice.items = [
            InvoiceItem(
                product_id=product.id, hsn_sac="0402", quantity=1, unit_price=100, gst_rate=18,
                taxable_amount=100, tax_amount=18, cgst_amount=9, sgst_amount=9, igst_amount=0, line_total=118,
            )
            for _ in range(20)
        ]
        db_session.add(invoice)
    db_session.commit()

    started = time.perf_counter()
    response = client.get(URL)
    elapsed = time.perf_counter() - started
    rows = _rows(_workbook(response)["Sales"])

    print(f"5,000 item rows: {elapsed:.2f} s, {len(response.content):,} bytes")
    assert len(rows) == 5000
    assert sum(_dec(row["Item Total"]) for row in rows) == Decimal("590000.00")
    assert sum(_dec(row["Invoice Total"]) for row in rows) == Decimal("590000.00")
    assert elapsed < 30, f"5,000 item rows took {elapsed:.1f} s"


def test_company_slug_is_ascii_lower_case_with_dashes():
    from src.services.invoice_items_export import company_slug

    assert company_slug("Kumar Traders") == "kumar-traders"
    assert company_slug("  Café Déjà Vu (Pune) ") == "cafe-deja-vu-pune"
    assert company_slug("शर्मा स्टोर्स") == "company"
    assert company_slug(None) == "company"


# ---------------------------------------------------------------------------
# Credit notes sheet
# ---------------------------------------------------------------------------

def _note(client, invoice, lines, *, note_type="return", when=None):
    """``lines``: (index of the bill's item, quantity) pairs."""
    return ok(client.post("/api/credit-notes/", json={
        "ledger_id": invoice["ledger_id"],
        "invoice_ids": [invoice["id"]],
        "credit_note_type": note_type,
        "direction": "outward",
        **({"credit_note_date": when} if when else {}),
        "items": [
            {"invoice_id": invoice["id"], "invoice_item_id": invoice["items"][index]["id"], "quantity": quantity}
            for index, quantity in lines
        ],
    }), 201)


def _note_rows(client, **params):
    return _rows(_workbook(client.get(URL, params=params))["Credit notes"])


def test_intrastate_note_has_one_negative_row_per_item(client, shop):
    bill = _bill(client, shop["local"], [_line(shop["rice"], 10, 420), _line(shop["milk"], 24, 150)])
    note = _note(client, bill, [(0, 4), (1, 2.5)], when="2026-12-06")

    workbook = _workbook(client.get(URL))
    assert workbook.sheetnames == ["Sales", "Purchases", "Credit notes"]
    assert [cell.value for cell in workbook["Credit notes"][1]] == CREDIT_NOTE_HEADINGS
    first, second = _rows(workbook["Credit notes"])

    assert first["Credit Note Date"] == datetime(2026, 12, 6)
    assert first["Credit Note Number"] == second["Credit Note Number"] == note["credit_note_number"]
    assert first["Original Invoice Number"] == second["Original Invoice Number"] == bill["invoice_number"]
    assert first["Customer Name"] == "Sharma Stores" and first["Customer GSTIN"] == COMPANY_GSTIN
    assert (first["Item Name"], first["HSN/SAC"], first["Quantity"], first["GST Rate (%)"]) == ("Basmati Rice 5 kg", "1006", -4, 5)
    assert (first["Taxable Value"], first["CGST"], first["SGST"], first["IGST"], first["Item Total"]) == (-1680, -42, -42, 0, -1764)
    assert (second["Item Name"], second["HSN/SAC"], second["Quantity"]) == ("Milk Powder", "0402", -2.5)
    assert (second["Taxable Value"], second["CGST"], second["SGST"], second["Item Total"]) == (-375, -9.38, -9.38, -393.76)
    # The note's total on its first row only.
    assert (first["Credit Note Total"], second["Credit Note Total"]) == (-note["total_amount"], None)


def test_interstate_note_is_igst_only_and_a_zero_is_not_negative(client, shop):
    bill = _bill(client, shop["other_state"], [_line(shop["fan"], 4, 1850)])
    _note(client, bill, [(0, 1)])

    (row,) = _note_rows(client)
    assert (row["Taxable Value"], row["CGST"], row["SGST"], row["IGST"], row["Item Total"]) == (-1850, 0, 0, -333, -2183)
    assert row["Customer GSTIN"] == OTHER_STATE_GSTIN
    cgst = _cells(_workbook(client.get(URL))["Credit notes"])[0]["CGST"]
    assert str(cgst.value) == "0" or str(cgst.value) == "0.0"
    assert not str(cgst.value).startswith("-")


def test_note_rows_add_up_to_the_note_and_to_the_gstr1_csv(client, db_session, shop):
    local = _bill(client, shop["walk_in"], [_line(shop["rice"], 10, 420, discount_type="percentage", discount_value=10), _line(shop["fan"], 3, 999)], tax_inclusive=True)
    other = _bill(client, shop["other_state"], [_line(shop["fan"], 2, 1849.5), _line(shop["rice"], 7, 420)], discount_type="net", discount_value=100)
    tcs = _bill(client, shop["walk_in"], [_line(shop["fan"], 1, 100000)], tcs_section_id=_section_id(db_session, SCRAP_2025))
    notes = [
        _note(client, local, [(0, 3), (1, 1)], when="2026-12-02"),
        _note(client, other, [(0, 1), (1, 7)], when="2026-12-03"),
        _note(client, tcs, [(0, 1)], when="2026-12-04"),
    ]
    assert Decimal(str(notes[2]["tcs_amount"])) > 0

    rows = _note_rows(client)
    by_note = defaultdict(list)
    for row in rows:
        by_note[row["Credit Note Number"]].append(row)
    assert set(by_note) == {note["credit_note_number"] for note in notes}
    for note in notes:
        mine = by_note[note["credit_note_number"]]
        for heading, field in (("Taxable Value", "taxable_amount"), ("CGST", "cgst_amount"), ("SGST", "sgst_amount"), ("IGST", "igst_amount")):
            assert sum(_dec(row[heading]) for row in mine) == -_dec(note[field]), (note["credit_note_number"], heading)
        assert _dec(mine[0]["Credit Note Total"]) == -_dec(note["total_amount"])
        assert sum(_dec(row["Item Total"]) for row in mine) == _dec(mine[0]["Credit Note Total"])
        assert [row["Credit Note Total"] for row in mine[1:]] == [None] * (len(mine) - 1)

    # The same figures as the GSTR-1 CSV: a column adds up to what is filed.
    response = client.get(
        "/api/ledgers/tax-ledger/gstr1/export-csv", params={"from_date": "2026-12-01", "to_date": "2026-12-31"},
    )
    assert response.status_code == 200, response.text
    gstr1 = list(csv.DictReader(io.StringIO(response.content.decode("utf-8-sig"))))
    csv_notes = {r["Invoice Number"]: r for r in gstr1 if r["Invoice Number"] in by_note}
    assert set(csv_notes) == set(by_note)
    for number, mine in by_note.items():
        for heading in ("Taxable Value", "CGST", "SGST", "IGST"):
            assert sum(_dec(row[heading]) for row in mine) == _dec(csv_notes[number][heading]), (number, heading)
        assert _dec(mine[0]["Credit Note Total"]) == _dec(csv_notes[number]["Total Invoice Value"])


def test_discount_note_row_has_the_saved_amounts(client, shop):
    bill = _bill(client, shop["local"], [_line(shop["fan"], 2, 1850)])
    note = ok(client.post("/api/credit-notes/", json={
        "ledger_id": bill["ledger_id"], "invoice_ids": [bill["id"]], "credit_note_type": "discount", "direction": "outward",
        "items": [{"invoice_id": bill["id"], "invoice_item_id": bill["items"][0]["id"], "discount_amount_inclusive": 118}],
    }), 201)

    (row,) = _note_rows(client)
    assert (row["Taxable Value"], row["CGST"], row["SGST"], row["Item Total"]) == (-100, -9, -9, -118)
    assert row["Credit Note Total"] == -note["total_amount"] == -118


def test_cancelled_note_only_with_show_cancelled_grey_and_struck_through(client, shop):
    bill = _bill(client, shop["local"], [_line(shop["rice"], 10, 420)])
    kept = _note(client, bill, [(0, 1)])
    cancelled = _note(client, bill, [(0, 2)])
    ok(client.post(f"/api/credit-notes/{cancelled['id']}/cancel"))

    assert [row["Credit Note Number"] for row in _note_rows(client)] == [kept["credit_note_number"]]

    cells = _cells(_workbook(client.get(URL, params={"show_cancelled": True}))["Credit notes"])
    assert [row["Status"].value if "Status" in row else None for row in cells] == [None, None]
    struck = next(row for row in cells if row["Credit Note Number"].value == cancelled["credit_note_number"])
    # The amounts stay, so the row still matches the note.
    assert struck["Credit Note Total"].value == -cancelled["total_amount"]
    assert struck["Taxable Value"].value == -840
    for cell in struck.values():
        assert cell.font.strike and cell.font.color.rgb == "FF808080", cell.coordinate
    active = next(row for row in cells if row["Credit Note Number"].value == kept["credit_note_number"])
    assert not active["Credit Note Number"].font.strike


def test_notes_are_chosen_by_their_own_date_and_oldest_first(client, shop):
    bill = _bill(client, shop["local"], [_line(shop["rice"], 20, 420)], when="2026-11-20")
    november = _note(client, bill, [(0, 1)], when="2026-11-25")
    late = _note(client, bill, [(0, 1)], when="2026-12-05")
    early = _note(client, bill, [(0, 1)], when="2026-12-02")

    # The bill is from November; the notes are what the period asks for.
    params = {"date_from": "2026-12-01", "date_to": "2026-12-07"}
    assert [row["Credit Note Number"] for row in _note_rows(client, **params)] == [
        early["credit_note_number"], late["credit_note_number"],
    ]
    assert _rows(_workbook(client.get(URL, params=params))["Sales"]) == []
    assert [row["Credit Note Number"] for row in _note_rows(client)] == [
        november["credit_note_number"], early["credit_note_number"], late["credit_note_number"],
    ]
    # The last day counts whole.
    assert len(_note_rows(client, date_from="2026-12-05", date_to="2026-12-05")) == 1


def test_note_filters_follow_search_and_product(client, shop):
    sharma = _bill(client, shop["local"], [_line(shop["rice"], 5, 420), _line(shop["fan"], 2, 1850)])
    gupta = _bill(client, shop["other_state"], [_line(shop["milk"], 5, 150)])
    first = _note(client, sharma, [(0, 1), (1, 1)])
    second = _note(client, gupta, [(0, 1)])

    def numbers(**params):
        return sorted({row["Credit Note Number"] for row in _note_rows(client, **params)})

    both = sorted([first["credit_note_number"], second["credit_note_number"]])
    assert numbers() == both
    assert numbers(search=first["credit_note_number"]) == [first["credit_note_number"]]
    assert numbers(search="gupta") == [second["credit_note_number"]]
    assert numbers(search=gupta["invoice_number"]) == [second["credit_note_number"]]
    assert numbers(search="milk") == [second["credit_note_number"]]
    assert numbers(search="nothing like it") == []
    # A product matches the note; all of its items are listed.
    rows = _note_rows(client, product_id=shop["fan"])
    assert {row["Item Name"] for row in rows} == {"Basmati Rice 5 kg", "Table Fan 400 mm"}
    # The financial year the list is limited to.
    assert numbers(financial_year_id=shop["fy"]["id"]) == both
    assert numbers(financial_year_id=shop["fy"]["id"] + 999) == []


def test_the_credit_notes_sheet_follows_the_voucher_type(client, shop):
    sale = _bill(client, shop["local"], [_line(shop["rice"], 5, 420)])
    _note(client, sale, [(0, 1)])
    purchase = _bill(client, shop["other_state"], [_line(shop["rice"], 5, 380)], voucher_type="purchase", supplier_invoice_number="GW/1")
    supplier_note = ok(client.post("/api/credit-notes/", json={
        "ledger_id": purchase["ledger_id"], "invoice_ids": [purchase["id"]], "direction": "inward",
        "supplier_credit_note_number": "GW-CN-1", "supplier_credit_note_date": DAY,
        "items": [{"invoice_id": purchase["id"], "invoice_item_id": purchase["items"][0]["id"], "quantity": 1}],
    }), 201)

    assert supplier_note["direction"] == "inward"
    # A note against a purchase is the supplier's: not on our sheet.
    assert {row["Original Invoice Number"] for row in _note_rows(client)} == {sale["invoice_number"]}
    assert _workbook(client.get(URL, params={"voucher_type": "sales"})).sheetnames == ["Sales", "Credit notes"]
    assert "Credit notes" not in _workbook(client.get(URL, params={"voucher_type": "purchase"})).sheetnames


def test_note_cells_are_dates_numbers_and_text(client, shop):
    bill = _bill(client, shop["local"], [_line(shop["milk"], 24, 150)])
    _note(client, bill, [(0, 2.5)])

    (cells,) = _cells(_workbook(client.get(URL))["Credit notes"])
    assert cells["Credit Note Date"].is_date and cells["Credit Note Date"].number_format == "DD-MM-YYYY"
    for heading in ("Credit Note Number", "Original Invoice Number", "Customer Name", "Customer GSTIN", "Item Name", "HSN/SAC"):
        assert cells[heading].data_type == "s", heading
    assert cells["HSN/SAC"].value == "0402"
    for heading in ("Taxable Value", "CGST", "SGST", "IGST", "Item Total", "Credit Note Total"):
        assert cells[heading].number_format == "0.00" and cells[heading].alignment.horizontal == "right", heading
        assert isinstance(cells[heading].value, (int, float)), heading
    assert cells["Quantity"].value == -2.5 and cells["GST Rate (%)"].value == 5
    assert cells["Quantity"].number_format == "General"


def test_a_walk_in_customers_note_has_an_empty_gstin(client, shop):
    bill = _bill(client, shop["walk_in"], [_line(shop["rice"], 2, 420)])
    _note(client, bill, [(0, 1)])

    (row,) = _note_rows(client)
    assert row["Customer Name"] == "Walk-in customer"
    assert row["Customer GSTIN"] is None


def test_a_note_for_a_name_starting_with_a_formula_sign_stays_text(client, shop):
    ledger = _ledger(client, '=HYPERLINK("http://example.com","pay")')
    bill = _bill(client, ledger, [_line(shop["rice"], 2, 420)])
    _note(client, bill, [(0, 1)])

    (cells,) = _cells(_workbook(client.get(URL))["Credit notes"])
    assert cells["Customer Name"].data_type == "s" and cells["Customer Name"].quotePrefix
    assert cells["Customer Name"].value.startswith("=HYPERLINK")


def test_notes_of_another_company_are_not_in_the_file(client, tenants, act_as):
    act_as(tenants.user_b)
    assert _note_rows(client) == []
    # Even when the search names A's note and bill.
    assert _note_rows(client, search=tenants.credit_note["credit_note_number"]) == []
    assert _note_rows(client, search=tenants.invoice["invoice_number"]) == []
    assert _note_rows(client, product_id=tenants.product) == []

    act_as(tenants.user_a)
    assert len(_note_rows(client)) == len(tenants.credit_note["items"])
