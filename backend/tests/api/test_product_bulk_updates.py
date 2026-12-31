import csv
import io
from contextlib import contextmanager

import pytest

from app_main import app
from src.api.deps import get_current_user
from src.models.company import CompanyProfile
from src.models.product import Product
from src.models.product_bulk_update import ProductBulkUpdate
from src.models.user import User, UserRole


BASE = "/api/products/bulk-update"


def create_product(client, sku="BULK-1", name="Bulk test product"):
    response = client.post("/api/products/", json={
        "sku": sku, "name": name, "price": 100, "purchase_price": 70,
        "initial_quantity": 10, "gst_rate": 18, "hsn_sac": "01012100",
    })
    assert response.status_code == 200, response.text
    return response.json()["id"]


def preview(client, lines):
    response = client.post(f"{BASE}/preview", files={"file": ("changes.csv", lines, "text/csv")})
    assert response.status_code == 200, response.text
    return response.json()


def test_preview_zero_blank_inclusive_hsn_and_idempotent_save(client, db_session):
    product_id = create_product(client)
    exported = client.get(f"{BASE}/export")
    assert exported.status_code == 200
    rows = list(csv.DictReader(io.StringIO(exported.content.decode("utf-8-sig"))))
    assert rows[0]["Product ID"] == str(product_id)
    assert rows[0]["HSN/SAC"] == "HSN:01012100"
    assert rows[0]["Replacement Stock"] == ""

    data = preview(client,
        "Product ID,Product Name,Purchase Price,Purchase Price GST,Selling Price,"
        "Selling Price GST,HSN/SAC,Replacement Stock\n"
        f"{product_id},Name: BULK TEST PRODUCT,0,Exclusive,236,Inclusive,hsn:01012910,\n")
    assert data["errors"] == []
    assert data["changes"][0]["fields"] == {
        "purchase_price": {"old": "70.00", "new": "0.00"},
        "price": {"old": "100.00", "new": "200.00"},
        "hsn_sac": {"old": "01012100", "new": "01012910"},
    }

    movement = client.post("/api/inventory/adjust", json={"product_id": product_id, "quantity": 5})
    assert movement.status_code == 200, movement.text
    for _ in range(2):
        response = client.post(f"{BASE}/confirm", json={"token": data["token"]})
        assert response.status_code == 200, response.text
        assert response.json() == {"updated": 1}
    product = client.get("/api/products/with-inventory").json()["items"][0]
    assert (product["purchase_price"], product["selling_price"], product["hsn_sac"]) == (0, 200, "01012910")
    assert product["current_stock"] == 15
    assert db_session.query(ProductBulkUpdate).count() == 1


def test_stock_is_separate_and_stale_preview_cannot_update_any_product(client):
    first = create_product(client)
    second = create_product(client, "BULK-2", "Second")
    content = (
        "Product ID,Selling Price,Selling Price GST,Replacement Stock\n"
        f"{first},200,Exclusive,0\n{second},300,Exclusive,\n"
    )
    data = preview(client, content)
    assert data["errors"] == []
    confirmation = {"token": data["token"]}
    assert client.post(f"{BASE}/confirm", json=confirmation).status_code == 400
    assert client.post("/api/inventory/adjust", json={"product_id": first, "quantity": 1}).status_code == 200
    confirmation["confirm_stock"] = True
    assert client.post(f"{BASE}/confirm", json=confirmation).status_code == 409
    assert client.get(f"/api/products/{second}").json()["price"] == 100

    confirmation["token"] = preview(client, content)["token"]
    assert client.post(f"{BASE}/confirm", json=confirmation).status_code == 200
    products = {product["id"]: product for product in client.get("/api/products/with-inventory").json()["items"]}
    assert products[first]["current_stock"] == 0
    assert products[second]["current_stock"] == 10


def test_rejects_unknown_ambiguous_duplicate_and_invalid_rows(client):
    first = create_product(client)
    second = create_product(client, "BULK-2", "Same name")
    create_product(client, "BULK-3", "Same name")
    data = preview(client,
        "Product ID,Product Name,Purchase Price,Purchase Price GST\n"
        "999999,Bulk test product,1,Exclusive\n"
        ",Same name,1,Exclusive\n"
        ",Bulk test product,1,Exclusive\n"
        f"{first},,1,Exclusive\n{second},,-1,Exclusive\n")
    assert data["token"] is None
    assert [error["row"] for error in data["errors"]] == [2, 3, 5, 6]
    assert data["changes"][0]["id"] == first


@contextmanager
def as_role(role):
    previous = app.dependency_overrides.get(get_current_user)
    app.dependency_overrides[get_current_user] = lambda: User(id=1, email="test@example.com", role=role)
    try:
        yield
    finally:
        app.dependency_overrides[get_current_user] = previous


def other_company(db_session) -> int:
    company = CompanyProfile(
        name="Second Shop", address="Pune", gst="27ZZZZZ1234F1ZH",
        phone_number="8888888888", currency_code="INR",
    )
    db_session.add(company)
    db_session.commit()
    return company.id


def first_error(client, content):
    data = preview(client, content)
    assert data["token"] is None
    return data["errors"][0]["message"]


def test_product_id_from_another_company_is_unknown(client, db_session):
    create_product(client)  # creates the default company, so the second one is not the fallback
    other = other_company(db_session)
    foreign = create_product_in(client, other)
    assert first_error(
        client, f"Product ID,Selling Price,Selling Price GST\n{foreign},200,Exclusive\n"
    ) == f"No item with Product ID {foreign} in your catalogue."


def create_product_in(client, company_id, sku="OTHER-1", name="Other product"):
    response = client.post("/api/products/", headers={"X-Company-Id": str(company_id)}, json={
        "sku": sku, "name": name, "price": 100, "purchase_price": 70,
        "initial_quantity": 10, "gst_rate": 18,
    })
    assert response.status_code == 200, response.text
    return response.json()["id"]


def test_preview_from_one_company_cannot_be_confirmed_in_another(client, db_session):
    product_id = create_product(client)
    other = other_company(db_session)
    data = preview(client, f"Product ID,Selling Price,Selling Price GST\n{product_id},200,Exclusive\n")
    response = client.post(
        f"{BASE}/confirm", json={"token": data["token"]}, headers={"X-Company-Id": str(other)},
    )
    assert response.status_code == 403, response.text
    assert db_session.query(ProductBulkUpdate).count() == 0
    assert client.get(f"/api/products/{product_id}").json()["price"] == 100


def test_staff_cannot_export_preview_or_confirm(client):
    product_id = create_product(client)
    data = preview(client, f"Product ID,Selling Price,Selling Price GST\n{product_id},200,Exclusive\n")
    with as_role(UserRole.staff):
        assert client.get(f"{BASE}/export").status_code == 403
        files = {"file": ("changes.csv", "Product ID,Selling Price,Selling Price GST\n", "text/csv")}
        assert client.post(f"{BASE}/preview", files=files).status_code == 403
        assert client.post(f"{BASE}/confirm", json={"token": data["token"]}).status_code == 403
    assert client.get(f"/api/products/{product_id}").json()["price"] == 100


@pytest.mark.parametrize("flags", [{"track_serials": True}, {"maintain_inventory": False}])
def test_stock_replacement_refused_without_plain_inventory(client, db_session, flags):
    product_id = create_product(client)
    db_session.query(Product).filter(Product.id == product_id).update(flags)
    db_session.commit()
    assert first_error(
        client, f"Product ID,Replacement Stock\n{product_id},5\n"
    ) == "Stock replacement requires inventory tracking without serial numbers"


def test_fractional_stock_refused_for_whole_number_product(client):
    product_id = create_product(client)
    assert first_error(
        client, f"Product ID,Replacement Stock\n{product_id},2.5\n"
    ) == "Stock must be a whole number for this product"


def test_gst_inclusive_price_that_does_not_divide_evenly_is_rounded(client):
    product_id = create_product(client)
    data = preview(client, f"Product ID,Selling Price,Selling Price GST\n{product_id},100,Inclusive\n")
    assert data["changes"][0]["fields"]["price"] == {"old": "100.00", "new": "84.75"}
    assert client.post(f"{BASE}/confirm", json={"token": data["token"]}).status_code == 200
    assert client.get(f"/api/products/{product_id}").json()["price"] == 84.75


def test_name_matching_ignores_case_and_prefix(client):
    product_id = create_product(client)
    for cell in ("Name: bulk TEST product", "BULK test PRODUCT", "name:Bulk test product"):
        data = preview(client, f"Product Name,Selling Price,Selling Price GST\n{cell},200,Exclusive\n")
        assert data["errors"] == []
        assert data["changes"][0]["id"] == product_id


def test_name_that_disagrees_with_product_id_is_rejected(client):
    first = create_product(client)
    create_product(client, "BULK-2", "Second")
    assert first_error(
        client,
        "Product ID,Product Name,Selling Price,Selling Price GST\n"
        f"{first},Name: Second,200,Exclusive\n",
    ) == "Product name does not match the product ID"


def test_confirm_tracks_counts_only(client, monkeypatch):
    from src.api.routes import product_bulk_updates

    sent = []
    monkeypatch.setattr(product_bulk_updates, "track", lambda *args: sent.append(args))
    first = create_product(client)
    second = create_product(client, "BULK-2", "Second")
    data = preview(
        client,
        "Product ID,Selling Price,Selling Price GST,Replacement Stock\n"
        f"{first},200,Exclusive,3\n{second},300,Exclusive,\n",
    )
    response = client.post(f"{BASE}/confirm", json={"token": data["token"], "confirm_stock": True})
    assert response.status_code == 200, response.text
    assert [(event, props) for event, _, props in sent] == [
        ("products_bulk_updated", {"product_count": 2, "stock_count": 1})
    ]


def _encoded_preview(client, raw, name="changes.csv"):
    return client.post(f"{BASE}/preview", files={"file": (name, raw, "text/csv")})


def test_preview_reads_excel_windows_encodings(client):
    product_id = create_product(client, name="Border ½ cloth")
    text = f"Product ID,Product Name,Selling Price,Selling Price GST\n{product_id},Border ½ cloth,150,Exclusive\n"
    for raw in (
        text.encode("cp1252"),
        b"\xff\xfe" + text.replace(",", "\t").encode("utf-16-le"),
        b"\xef\xbb\xbf" + text.encode("utf-8"),
        text.encode("utf-8"),
    ):
        response = _encoded_preview(client, raw)
        assert response.status_code == 200, response.text
        data = response.json()
        assert data["errors"] == []
        assert data["changes"][0]["fields"]["price"]["new"] == "150.00"


def test_preview_excel_file_gets_plain_error(client):
    response = _encoded_preview(client, b"PK\x03\x04\xea\x00binary", "changes.xlsx")
    assert response.status_code == 400
    detail = response.json()["detail"]
    assert "Save As" in detail and "CSV UTF-8" in detail
    assert "codec" not in detail.lower()


def refused(client, content):
    response = client.post(f"{BASE}/preview", files={"file": ("changes.csv", content, "text/csv")})
    assert response.status_code == 400, response.text
    return response.json()["detail"]


def test_import_sheet_is_refused_with_a_code_naming_only_the_columns_found(client):
    create_product(client)
    both = refused(client, "Item Name,Item Code,HSN Code,Selling Price,Tax,Current Stock\nPipe,P1,7307,10,18,5\n")
    assert both["code"] == "bulk_update_import_sheet"
    assert both["message"] == (
        "This looks like an import sheet: it has Item Name and Item Code columns. "
        "Bulk update only reads the file from Download update CSV. "
        "To add or change items from your own sheet, use Import."
    )
    name_only = refused(client, "item_name,Selling Price\nPipe,10\n")
    assert name_only["code"] == "bulk_update_import_sheet"
    assert "it has an Item Name column. " in name_only["message"]
    assert "Item Code" not in name_only["message"]
    code_only = refused(client, " ITEM CODE ,Product ID\nP1,1\n")
    assert "it has an Item Code column. " in code_only["message"]
    assert "Item Name" not in code_only["message"]


def test_other_unknown_columns_are_named_up_to_five_then_an_ellipsis(client):
    create_product(client)
    few = refused(client, "Product ID,Category,MRP\n1,a,b\n")
    assert few["code"] == "bulk_update_unknown_columns"
    assert few["message"] == (
        "These columns aren't in the update CSV: Category, MRP. "
        "Keep the column names from Download update CSV."
    )
    many = refused(client, "Product ID,C1,C2,C3,C4,C5,C6\n1,a,b,c,d,e,f\n")
    assert "C1, C2, C3, C4, C5, …." in many["message"]
    assert "C6" not in many["message"]
    five = refused(client, "Product ID,C1,C2,C3,C4,C5\n1,a,b,c,d,e\n")
    assert "C1, C2, C3, C4, C5." in five["message"] and "…" not in five["message"]


def test_header_without_product_id_or_name_is_refused(client):
    create_product(client)
    detail = refused(client, "Selling Price,Selling Price GST\n10,Exclusive\n")
    assert detail["code"] == "bulk_update_unknown_columns"
    assert "Product ID or Product Name" in detail["message"]


def test_unknown_product_id_rows_carry_a_code_and_other_rows_do_not(client):
    first = create_product(client)
    data = preview(client,
        "Product ID,Selling Price,Selling Price GST\n"
        "101,5,Exclusive\n102,5,Exclusive\n"
        f"{first},-1,Exclusive\n")
    assert [(e["row"], e["message"], e.get("code")) for e in data["errors"]] == [
        (2, "No item with Product ID 101 in your catalogue.", "unknown_product_id"),
        (3, "No item with Product ID 102 in your catalogue.", "unknown_product_id"),
        (4, "Enter a non-negative number with at most 2 decimal places", None),
    ]


def test_export_csv_still_previews_and_saves(client):
    product_id = create_product(client)
    exported = client.get(f"{BASE}/export").content.decode("utf-8-sig")
    edited = exported.replace(",70.00,Exclusive,100.00,Exclusive,", ",70.00,Exclusive,150,Exclusive,")
    data = preview(client, edited)
    assert data["errors"] == []
    assert data["changes"][0]["fields"]["price"] == {"old": "100.00", "new": "150.00"}
    assert client.post(f"{BASE}/confirm", json={"token": data["token"]}).json() == {"updated": 1}
    assert product_id
