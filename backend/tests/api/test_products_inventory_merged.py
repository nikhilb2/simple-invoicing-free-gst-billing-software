"""Tests for the merged Products+Inventory endpoint and CSV export/import."""

import csv
import io
import pytest
from fastapi.testclient import TestClient

from src.models.product import Product


def _create_product(client: TestClient, sku: str, name: str, price: float = 99.0, gst_rate: float = 18.0, maintain_inventory: bool = True, initial_quantity: float = 0) -> dict:
    res = client.post("/api/products/", json={
        "sku": sku,
        "name": name,
        "price": price,
        "gst_rate": gst_rate,
        "maintain_inventory": maintain_inventory,
        "initial_quantity": initial_quantity,
    })
    assert res.status_code == 200, f"Failed to create product: {res.text}"
    return res.json()


class TestProductsWithInventory:
    @pytest.mark.parametrize(
        "allow_decimal, quantity, status, expected_stock",
        [(False, 2.5, 400, 10), (False, 3, 200, 3), (True, 2.5, 200, 2.5)],
    )
    def test_update_inventory_respects_whole_number_products(
        self, client, allow_decimal, quantity, status, expected_stock
    ):
        response = client.post("/api/products/", json={
            "sku": "WHOLE-STOCK",
            "name": "Whole Stock",
            "price": 99,
            "initial_quantity": 10,
            "allow_decimal": allow_decimal,
        })
        assert response.status_code == 200, response.text
        product = response.json()

        response = client.put(f"/api/products/{product['id']}/with-inventory", json={
            "current_stock": quantity,
        })
        assert response.status_code == status, response.text
        if status == 400:
            assert response.json()["detail"] == "Quantity must be a whole number for this product"

        listing = client.get("/api/products/with-inventory?search=Whole Stock")
        assert listing.status_code == 200
        assert listing.json()["items"][0]["current_stock"] == expected_stock

    def test_list_products_with_inventory(self, client):
        _create_product(client, "PI001", "Widget A", price=50, initial_quantity=10)
        _create_product(client, "PI002", "Widget B", price=75, initial_quantity=5)
        _create_product(client, "PI003", "Service C", price=100, maintain_inventory=False)

        res = client.get("/api/products/with-inventory")
        assert res.status_code == 200
        data = res.json()
        assert "items" in data
        assert data["total"] >= 3

        items = data["items"]
        names = {item["name"] for item in items}
        assert "Widget A" in names
        assert "Widget B" in names
        assert "Service C" in names

        # Verify inventory fields
        for item in items:
            if item["name"] == "Widget A":
                assert item["current_stock"] == 10
                assert item["status"] == "active"
            elif item["name"] == "Widget B":
                assert item["current_stock"] == 5
            elif item["name"] == "Service C":
                assert item["current_stock"] == 0
                assert item["status"] == "inactive"

    def test_search_products_with_inventory(self, client):
        _create_product(client, "SRCH1", "Apple Juice")
        _create_product(client, "SRCH2", "Banana Bread")
        _create_product(client, "SRCH3", "Orange Soda")

        res = client.get("/api/products/with-inventory?search=banana")
        assert res.status_code == 200
        data = res.json()
        assert data["total"] == 1
        assert data["items"][0]["name"] == "Banana Bread"

        res = client.get("/api/products/with-inventory?search=SRCH")
        assert res.status_code == 200
        data = res.json()
        assert data["total"] >= 3

    def test_status_filter(self, client):
        _create_product(client, "FILT1", "Tracked Item", maintain_inventory=True, initial_quantity=5)
        _create_product(client, "FILT2", "Untracked Item", maintain_inventory=False)

        res = client.get("/api/products/with-inventory?status=active")
        assert res.status_code == 200
        data = res.json()
        for item in data["items"]:
            assert item["status"] == "active"

        res = client.get("/api/products/with-inventory?status=inactive")
        assert res.status_code == 200
        data = res.json()
        for item in data["items"]:
            assert item["status"] == "inactive"

    def test_sort_by_price(self, client):
        _create_product(client, "SORT1", "Cheap", price=10)
        _create_product(client, "SORT2", "Expensive", price=100)

        res = client.get("/api/products/with-inventory?sort_by=price&sort_order=asc")
        assert res.status_code == 200
        items = res.json()["items"]
        # Only consider items we just created
        prices = [i["selling_price"] for i in items if i["name"] in ("Cheap", "Expensive")]
        assert prices == sorted(prices)

    def test_update_product_with_inventory(self, client):
        p = _create_product(client, "UPD1", "Update Me", price=25, initial_quantity=3)

        # Update name and price
        res = client.put(f"/api/products/{p['id']}/with-inventory", json={
            "name": "Updated Name",
            "selling_price": 30,
        })
        assert res.status_code == 200
        data = res.json()
        assert data["name"] == "Updated Name"
        assert data["selling_price"] == 30

        # Verify via list endpoint
        list_res = client.get("/api/products/with-inventory?search=Updated")
        assert list_res.status_code == 200
        item = list_res.json()["items"][0]
        assert item["name"] == "Updated Name"
        assert item["selling_price"] == 30

    def test_update_inventory_stock(self, client):
        p = _create_product(client, "STK1", "Stock Test", initial_quantity=10)

        res = client.put(f"/api/products/{p['id']}/with-inventory", json={
            "current_stock": 25,
        })
        assert res.status_code == 200
        assert res.json()["current_stock"] == 25

        # Verify via list
        list_res = client.get("/api/products/with-inventory?search=Stock Test")
        assert list_res.json()["items"][0]["current_stock"] == 25

    def test_update_inventory_rejects_negative_stock(self, client):
        p = _create_product(client, "STK2", "Negative Stock", initial_quantity=10)

        res = client.put(f"/api/products/{p['id']}/with-inventory", json={
            "current_stock": -1,
        })
        assert res.status_code == 422

        list_res = client.get("/api/products/with-inventory?search=Negative Stock")
        assert list_res.json()["items"][0]["current_stock"] == 10

    def test_update_inventory_accepts_zero_stock(self, client):
        p = _create_product(client, "STK3", "Zero Stock", initial_quantity=10)

        res = client.put(f"/api/products/{p['id']}/with-inventory", json={
            "current_stock": 0,
        })
        assert res.status_code == 200
        assert res.json()["current_stock"] == 0

    def test_update_inventory_keeps_serial_tracked_guard(self, client, db_session):
        p = _create_product(client, "STK4", "Serial Stock", initial_quantity=0)
        db_session.query(Product).filter(Product.id == p["id"]).update({"track_serials": True})
        db_session.commit()

        res = client.put(f"/api/products/{p['id']}/with-inventory", json={
            "current_stock": 5,
        })
        assert res.status_code == 400
        assert "serial-tracked" in res.json()["detail"]

    def test_toggle_status(self, client):
        p = _create_product(client, "TOG1", "Toggle Me", maintain_inventory=True, initial_quantity=1)

        # Toggle to inactive
        res = client.put(f"/api/products/{p['id']}/with-inventory", json={"status": "inactive"})
        assert res.status_code == 200
        assert res.json()["status"] == "inactive"

        # Toggle back to active
        res = client.put(f"/api/products/{p['id']}/with-inventory", json={"status": "active"})
        assert res.status_code == 200
        assert res.json()["status"] == "active"

    def test_inactive_status_cannot_disable_serial_tracked_inventory(self, client):
        created = client.post("/api/products/", json={
            "sku": "SERIAL-ACTIVE", "name": "Tracked phone", "price": 100,
            "maintain_inventory": True, "track_serials": True,
            "initial_quantity": 1, "serial_numbers": ["Z1"],
        })
        assert created.status_code == 200, created.text
        product = created.json()

        response = client.put(f"/api/products/{product['id']}/with-inventory", json={
            "status": "inactive", "name": "Should not be saved",
        })
        assert response.status_code == 400, response.text
        assert response.json()["detail"] == "Serial-tracked products must maintain inventory"

        listing = client.get("/api/products/with-inventory?search=SERIAL-ACTIVE")
        assert listing.status_code == 200, listing.text
        item, = listing.json()["items"]
        assert item["name"] == "Tracked phone"
        assert item["status"] == "active"
        assert item["maintain_inventory"] is True
        assert item["track_serials"] is True
        assert item["current_stock"] == 1

    @pytest.mark.parametrize("body", [{"unit": "   "}, {"status": "archived"}])
    def test_update_rejects_blank_unit_and_unknown_status(self, client, body):
        # Issue #667: the update route must reject a blank unit and an
        # unknown status with 422 and leave the stored product untouched.
        res = client.post("/api/products/", json={
            "sku": "VAL1",
            "name": "Validate Me",
            "price": 99.0,
            "gst_rate": 18.0,
            "maintain_inventory": True,
            "initial_quantity": 0,
            "unit": "Pieces",
        })
        assert res.status_code == 200, res.text
        p = res.json()

        res = client.put(f"/api/products/{p['id']}/with-inventory", json=body)
        assert res.status_code == 422

        item = client.get("/api/products/with-inventory?search=Validate Me").json()["items"][0]
        assert item["unit"] == "Pieces"
        assert item["status"] == "active"

    def test_update_nonexistent_product(self, client):
        res = client.put("/api/products/99999/with-inventory", json={"name": "Ghost"})
        assert res.status_code == 404


class TestCSVExport:
    def test_export_csv(self, client):
        _create_product(client, "CSV1", "Alpha", price=10, gst_rate=5, initial_quantity=7)
        _create_product(client, "CSV2", "Beta", price=20, gst_rate=12)

        res = client.get("/api/products/export-csv")
        assert res.status_code == 200
        assert res.headers["content-type"].startswith("text/csv")

        content = res.text
        reader = csv.DictReader(io.StringIO(content))

        headers = reader.fieldnames
        assert "Item Name" in headers
        assert "Item Code" in headers
        assert "Selling Price" in headers
        assert "Current Stock" in headers
        assert "Tax" in headers

        rows = list(reader)
        skus = [r["Item Code"] for r in rows]
        assert "CSV1" in skus
        assert "CSV2" in skus


class TestCSVImport:
    def test_import_csv_creates_new_products(self, client):
        csv_content = (
            "Item Name,Item Code,Selling Price,Current Stock,Tax,Description,HSN Code,Unit\n"
            "Imported A,IMP001,15.50,20,18,Test desc,8471,Pieces\n"
            "Imported B,IMP002,25.00,5,0,,9983,Kg\n"
        )

        res = client.post(
            "/api/products/import-csv",
            files={"file": ("test.csv", csv_content.encode("utf-8"), "text/csv")},
        )
        assert res.status_code == 200
        data = res.json()
        assert data["created"] == 2
        assert data["updated"] == 0
        assert len(data["errors"]) == 0

        # Verify products exist
        list_res = client.get("/api/products/with-inventory?search=Imported")
        items = list_res.json()["items"]
        assert len(items) == 2

        imp_a = next(i for i in items if i["sku"] == "IMP001")
        assert imp_a["selling_price"] == 15.5
        assert imp_a["current_stock"] == 20
        assert imp_a["gst_rate"] == 18

        imp_b = next(i for i in items if i["sku"] == "IMP002")
        assert imp_b["selling_price"] == 25
        assert imp_b["current_stock"] == 5
        assert imp_b["unit"] == "Kg"

    def test_import_csv_updates_existing(self, client):
        p = _create_product(client, "IMP003", "Original Name", price=10, initial_quantity=3)

        csv_content = (
            "Item Name,Item Code,Selling Price,Current Stock\n"
            "Updated Name,IMP003,20,15\n"
        )

        res = client.post(
            "/api/products/import-csv",
            files={"file": ("test.csv", csv_content.encode("utf-8"), "text/csv")},
        )
        assert res.status_code == 200
        data = res.json()
        assert data["created"] == 0
        assert data["updated"] == 1

        # Verify update
        list_res = client.get("/api/products/with-inventory?search=Updated")
        items = list_res.json()["items"]
        assert len(items) == 1
        assert items[0]["name"] == "Updated Name"
        assert items[0]["selling_price"] == 20
        assert items[0]["current_stock"] == 15

    @pytest.mark.parametrize("extra_headers,extra_values,expected", [
        ("", "", (500, 300, 18, 7, 40)),
        (",Selling Price", ",600", (600, 300, 18, 7, 40)),
        (",Selling Price,Purchase Price,GST,Reorder Level,Stock",
         ",600,350,12%,9,20", (600, 350, 12, 9, 20)),
        (",Current Stock", ",0", (500, 300, 18, 7, 0)),
        (",Selling Price,Purchase Price,Tax,Reorder Level,Current Stock",
         ",,,,,", (0, 0, 0, 0, 0)),
    ])
    def test_import_csv_updates_only_supplied_columns(
        self, client, extra_headers, extra_values, expected,
    ):
        created = client.post("/api/products/", json={
            "sku": "KEEP-1", "name": "Original", "price": 500,
            "purchase_price": 300, "gst_rate": 18, "reorder_level": 7, "initial_quantity": 40,
        })
        assert created.status_code == 200, created.text

        csv_content = f"Item Name,Item Code{extra_headers}\nRenamed,KEEP-1{extra_values}\n"
        response = client.post(
            "/api/products/import-csv",
            files={"file": ("test.csv", csv_content.encode("utf-8"), "text/csv")},
        )
        assert response.status_code == 200, response.text
        assert response.json() == {"created": 0, "updated": 1, "errors": []}

        products = client.get("/api/products/with-inventory", params={"search": "KEEP-1"})
        assert products.status_code == 200, products.text
        item, = products.json()["items"]
        assert item["name"] == "Renamed"
        assert tuple(item[key] for key in (
            "selling_price", "purchase_price", "gst_rate", "reorder_level", "current_stock",
        )) == expected

    def test_import_csv_gst_rate_header_updates_existing_product(self, client):
        """A file headed GST Rate (no Tax/GST column) counts as a tax column, so an
        existing product's rate is replaced instead of silently kept."""
        _create_product(client, "IMP010", "Rate Holder", price=10, gst_rate=18, initial_quantity=2)

        csv_content = (
            "Item Name,Item Code,Selling Price,GST Rate\n"
            "Rate Holder,IMP010,10,12\n"
        )
        res = client.post(
            "/api/products/import-csv",
            files={"file": ("test.csv", csv_content.encode("utf-8"), "text/csv")},
        )
        assert res.status_code == 200, res.text
        assert res.json() == {"created": 0, "updated": 1, "errors": []}

        products = client.get("/api/products/with-inventory", params={"search": "IMP010"})
        assert products.status_code == 200, products.text
        item, = products.json()["items"]
        assert item["gst_rate"] == 12

    def test_import_csv_with_errors(self, client):
        csv_content = (
            "Item Name,Item Code,Selling Price\n"
            "Missing Code,,10\n"
            ",IMP004,10\n"
        )

        res = client.post(
            "/api/products/import-csv",
            files={"file": ("test.csv", csv_content.encode("utf-8"), "text/csv")},
        )
        assert res.status_code == 200
        data = res.json()
        assert data["created"] == 0  # Rows with errors are skipped
        assert len(data["errors"]) == 2

    def test_import_csv_extra_cells_errors_and_keeps_other_rows(self, client):
        """A row with more cells than the header errors, instead of failing
        the whole import with a 500, and the good rows still import (Issue #749)."""
        csv_content = (
            "Item Name,Item Code\n"
            "Widget,W-1,oops\n"
            "Gadget,G-1\n"
        )

        res = client.post(
            "/api/products/import-csv",
            files={"file": ("test.csv", csv_content.encode("utf-8"), "text/csv")},
        )
        assert res.status_code == 200
        data = res.json()
        assert data["created"] == 1
        assert data["updated"] == 0
        assert data["errors"] == [
            {
                "row": 2,
                "message": "This row has more cells than the header row. Check for an unquoted comma, for example in Description.",
            }
        ]

        items = client.get("/api/products/with-inventory?search=Gadget").json()["items"]
        assert len(items) == 1
        assert items[0]["sku"] == "G-1"
        assert client.get("/api/products/?search=Widget").json()["items"] == []

    def test_import_csv_fewer_cells_still_work(self, client):
        """Fewer cells than the header still import with missing cells blank
        (Issue #749)."""
        csv_content = (
            "Item Name,Item Code,Selling Price\n"
            "Only Name,IMP040\n"
        )

        res = client.post(
            "/api/products/import-csv",
            files={"file": ("test.csv", csv_content.encode("utf-8"), "text/csv")},
        )
        assert res.status_code == 200
        data = res.json()
        assert data["created"] == 1
        assert data["errors"] == []

    def test_import_csv_empty_file(self, client):
        res = client.post(
            "/api/products/import-csv",
            files={"file": ("empty.csv", b"", "text/csv")},
        )
        assert res.status_code == 200
        data = res.json()
        assert data["created"] == 0
        assert len(data["errors"]) > 0

    def test_import_csv_blank_lines_before_header_creates_products(self, client):
        """A blank first line, then a valid header and rows: 2 created (Issue #1084)."""
        csv_content = (
            "\n"
            "\n"
            "Item Name,Item Code,Selling Price,Current Stock\n"
            "Blank A,BLK001,10,2\n"
            "Blank B,BLK002,20,3\n"
        )

        res = client.post(
            "/api/products/import-csv",
            files={"file": ("test.csv", csv_content.encode("utf-8"), "text/csv")},
        )
        assert res.status_code == 200
        data = res.json()
        assert data["created"] == 2
        assert data["errors"] == []

    def test_import_csv_unknown_headers_gives_one_error_naming_missing_columns(self, client):
        """No recognisable Item Code or Item Name column: exactly one error,
        naming the missing columns and listing the headers found (Issue #1084)."""
        csv_content = (
            "Product Name,HSN,GST %,Price\n"
            "Widget,8471,18,100\n"
            "Gadget,9983,0,50\n"
        )

        res = client.post(
            "/api/products/import-csv",
            files={"file": ("test.csv", csv_content.encode("utf-8"), "text/csv")},
        )
        assert res.status_code == 200
        data = res.json()
        assert data["created"] == 0
        assert data["updated"] == 0
        assert len(data["errors"]) == 1
        message = data["errors"][0]["message"]
        assert "Item Name" in message
        assert "Item Code" in message
        assert "Found: Product Name, HSN, GST %, Price" in message
        assert "first row must be the header" in message

    def test_import_csv_title_row_above_header_gives_one_error(self, client):
        """A title row above the header is a header problem, not a row
        problem: one error, not one per row (Issue #1084)."""
        csv_content = (
            "Product List,,,,\n"
            "Widget,8471,18,100\n"
            "Gadget,9983,0,50\n"
        )

        res = client.post(
            "/api/products/import-csv",
            files={"file": ("test.csv", csv_content.encode("utf-8"), "text/csv")},
        )
        assert res.status_code == 200
        data = res.json()
        assert data["created"] == 0
        assert len(data["errors"]) == 1
        assert "Item Name" in data["errors"][0]["message"]
        assert "Item Code" in data["errors"][0]["message"]

    def test_import_csv_missing_only_one_required_column_gives_one_error(self, client):
        """Only one of the two required columns missing: the single error
        names just that column (Issue #1084)."""
        for csv_content, missing in (
            (
                "Item Name,Selling Price\n"
                "Widget,10\n",
                "the Item Code column",
            ),
            (
                "Item Code,Selling Price\n"
                "W-1,10\n",
                "the Item Name column",
            ),
        ):
            res = client.post(
                "/api/products/import-csv",
                files={"file": ("test.csv", csv_content.encode("utf-8"), "text/csv")},
            )
            assert res.status_code == 200
            data = res.json()
            assert data["created"] == 0
            assert len(data["errors"]) == 1
            assert data["errors"][0]["message"].startswith(
                f"We couldn't find {missing}."
            )

    def test_import_csv_semicolon_separated_creates_products(self, client):
        """A file separated by ';' instead of ',' reads correctly (Issue #1084)."""
        csv_content = (
            "Item Name;Item Code;Selling Price\n"
            "Semi A;SEM001;10\n"
            "Semi B;SEM002;20\n"
        )

        res = client.post(
            "/api/products/import-csv",
            files={"file": ("test.csv", csv_content.encode("utf-8"), "text/csv")},
        )
        assert res.status_code == 200
        data = res.json()
        assert data["created"] == 2
        assert data["errors"] == []

    def test_import_csv_bad_stock_cell_errors_and_keeps_stock(self, client):
        """An unreadable stock cell must error, not silently zero the inventory (Issue #556)."""
        _create_product(client, "IMP010", "Stock Keeper", price=10, initial_quantity=7)
        csv_content = (
            "Item Name,Item Code,Selling Price,Current Stock\n"
            "Stock Keeper,IMP010,12,ten\n"
        )
        res = client.post(
            "/api/products/import-csv",
            files={"file": ("test.csv", csv_content.encode("utf-8"), "text/csv")},
        )
        assert res.status_code == 200
        data = res.json()
        assert data["created"] == 0
        assert data["updated"] == 0
        assert data["errors"] == [{"row": 2, "message": "Invalid Current Stock for IMP010"}]

        # Nothing in the failed row was applied: stock and selling price unchanged
        item = client.get("/api/products/with-inventory?search=Stock Keeper").json()["items"][0]
        assert item["current_stock"] == 7
        assert item["selling_price"] == 10

    @pytest.mark.parametrize("header,cell,message", [
        ("Tax", "150", "Invalid Tax for IMP011"),
        ("Tax", "eighteen", "Invalid Tax for IMP011"),
        ("Tax", "nan", "Invalid Tax for IMP011"),
        ("Current Stock", "ten", "Invalid Current Stock for IMP011"),
        ("Current Stock", "-5", "Invalid Current Stock for IMP011"),
        ("Current Stock", "nan", "Invalid Current Stock for IMP011"),
        ("Current Stock", "inf", "Invalid Current Stock for IMP011"),
        ("Purchase Price", "three", "Invalid Purchase Price for IMP011"),
        ("Purchase Price", "-1", "Invalid Purchase Price for IMP011"),
        ("Reorder Level", "-2", "Invalid Reorder Level for IMP011"),
    ])
    def test_import_csv_unreadable_cell_errors(self, client, header, cell, message):
        """Bad tax/stock/purchase/reorder cells error their row instead of coercing to 0 (Issue #556)."""
        csv_content = (
            f"Item Name,Item Code,Selling Price,{header}\n"
            f"Cell A,IMP011,10,{cell}\n"
        )
        res = client.post(
            "/api/products/import-csv",
            files={"file": ("test.csv", csv_content.encode("utf-8"), "text/csv")},
        )
        assert res.status_code == 200
        data = res.json()
        assert data["created"] == 0
        assert data["updated"] == 0
        assert data["errors"] == [{"row": 2, "message": message}]

    @pytest.mark.parametrize("cell", ["nan", "inf", "-50"])
    def test_import_csv_bad_selling_price_errors_and_creates_nothing(self, client, cell):
        """nan/inf/negative Selling Price cells error their row and save nothing (Issue #584)."""
        csv_content = (
            "Item Name,Item Code,Selling Price\n"
            f"Bad Price,IMP012,{cell}\n"
        )
        res = client.post(
            "/api/products/import-csv",
            files={"file": ("test.csv", csv_content.encode("utf-8"), "text/csv")},
        )
        assert res.status_code == 200
        data = res.json()
        assert data["created"] == 0
        assert data["updated"] == 0
        assert data["errors"] == [{"row": 2, "message": "Invalid Selling Price for IMP012"}]
        assert client.get("/api/products/?search=Bad Price").json()["items"] == []

    @pytest.mark.parametrize("cell", ["0", ""])
    def test_import_csv_zero_or_empty_selling_price_still_imports(self, client, cell):
        """0 and an empty Selling Price cell still mean a price of 0 (Issue #584)."""
        csv_content = (
            "Item Name,Item Code,Selling Price\n"
            f"Free Item,IMP013,{cell}\n"
        )
        res = client.post(
            "/api/products/import-csv",
            files={"file": ("test.csv", csv_content.encode("utf-8"), "text/csv")},
        )
        assert res.status_code == 200
        data = res.json()
        assert data["created"] == 1
        assert data["errors"] == []
        item = client.get("/api/products/with-inventory?search=Free Item").json()["items"][0]
        assert item["selling_price"] == 0

    def test_import_csv_bad_selling_price_keeps_other_rows(self, client):
        """A row with a bad Selling Price errors, but other rows in the same
        file still import (Issue #584)."""
        csv_content = (
            "Item Name,Item Code,Selling Price\n"
            "Good Price,IMP014,10\n"
            "Bad Price,IMP015,-50\n"
        )
        res = client.post(
            "/api/products/import-csv",
            files={"file": ("test.csv", csv_content.encode("utf-8"), "text/csv")},
        )
        assert res.status_code == 200
        data = res.json()
        assert data["created"] == 1
        assert data["errors"] == [{"row": 3, "message": "Invalid Selling Price for IMP015"}]
        assert client.get("/api/products/?search=Good Price").json()["items"] != []
        assert client.get("/api/products/?search=Bad Price").json()["items"] == []

    @pytest.mark.parametrize("bad_hsn", ["402", "8471.30", "abcd"])
    def test_import_csv_invalid_hsn_errors_and_creates_nothing(self, client, bad_hsn):
        """A malformed HSN cell errors its row instead of saving the code (Issue #604)."""
        csv_content = (
            "Item Name,Item Code,Selling Price,HSN Code\n"
            f"Bad HSN,IMP030,10,{bad_hsn}\n"
        )
        res = client.post(
            "/api/products/import-csv",
            files={"file": ("test.csv", csv_content.encode("utf-8"), "text/csv")},
        )
        assert res.status_code == 200
        data = res.json()
        assert data["created"] == 0
        assert data["updated"] == 0
        assert data["errors"] == [
            {"row": 2, "message": "Invalid HSN Code for IMP030: must be 4, 6 or 8 digits"}
        ]
        assert client.get("/api/products/?search=Bad HSN").json()["items"] == []

    @pytest.mark.parametrize(
        "cell,stored",
        [("0402", "0402"), ("847130", "847130"), ("84713000", "84713000"), (" 8482 ", "8482")],
    )
    def test_import_csv_valid_hsn_is_stored_normalized(self, client, cell, stored):
        """Well-formed HSN codes import, with surrounding spaces stripped (Issue #604)."""
        csv_content = (
            "Item Name,Item Code,Selling Price,HSN Code\n"
            f"HSN Keeper,IMP031,10,{cell}\n"
        )
        res = client.post(
            "/api/products/import-csv",
            files={"file": ("test.csv", csv_content.encode("utf-8"), "text/csv")},
        )
        assert res.status_code == 200
        data = res.json()
        assert data["created"] == 1
        assert not any("Invalid HSN Code" in e["message"] for e in data["errors"])
        items = client.get("/api/products/?search=HSN Keeper").json()["items"]
        assert len(items) == 1
        assert items[0]["hsn_sac"] == stored

    def test_import_csv_invalid_hsn_leaves_existing_unchanged(self, client, db_session):
        """Re-importing an existing SKU with a bad HSN must not overwrite its code (Issue #604)."""
        from src.models.product import Product

        created = _create_product(client, "IMP032", "HSN Keeper", price=10)
        product = db_session.query(Product).filter(Product.id == created["id"]).first()
        product.hsn_sac = "8471"
        db_session.commit()

        csv_content = (
            "Item Name,Item Code,Selling Price,HSN Code\n"
            "HSN Keeper,IMP032,12,abcd\n"
            "Good Row,IMP033,10,8471\n"
        )
        res = client.post(
            "/api/products/import-csv",
            files={"file": ("test.csv", csv_content.encode("utf-8"), "text/csv")},
        )
        assert res.status_code == 200
        data = res.json()
        assert data["created"] == 1
        assert data["updated"] == 0
        assert {"row": 2, "message": "Invalid HSN Code for IMP032: must be 4, 6 or 8 digits"} in data["errors"]

        kept = db_session.query(Product).filter(Product.id == created["id"]).first()
        assert kept.hsn_sac == "8471"

    def test_import_csv_tax_percent_and_empty_cells(self, client):
        """'18%' imports as 18; empty optional cells still mean 0 / defaults (Issue #556)."""
        csv_content = (
            "Item Name,Item Code,Selling Price,Current Stock,Tax\n"
            "Pct A,IMP018,10,,18%\n"
            "Pct B,IMP019,10,,\n"
        )
        res = client.post(
            "/api/products/import-csv",
            files={"file": ("test.csv", csv_content.encode("utf-8"), "text/csv")},
        )
        assert res.status_code == 200
        data = res.json()
        assert data["created"] == 2
        assert data["errors"] == []
        items = {i["sku"]: i for i in client.get("/api/products/with-inventory?search=Pct").json()["items"]}
        assert items["IMP018"]["gst_rate"] == 18
        assert items["IMP019"]["current_stock"] == 0
        assert items["IMP019"]["gst_rate"] == 0

    def test_import_csv_accepts_gst_rate_and_tax_rate_headers(self, client):
        """'GST Rate' / 'Tax Rate' are tax columns, not extra ones (Issue #731)."""
        for header, sku, cell in (
            ("GST Rate", "IMP031", "18"),
            ("Tax Rate", "IMP032", "18"),
            ("GST", "IMP033", "18%"),
        ):
            csv_content = (
                f"Item Name,Item Code,Selling Price,{header}\n"
                f"Rate {sku},{sku},100,{cell}\n"
            )
            res = client.post(
                "/api/products/import-csv",
                files={"file": ("test.csv", csv_content.encode("utf-8"), "text/csv")},
            )
            assert res.status_code == 200
            data = res.json()
            assert data["created"] == 1, f"{header}: {data}"
            assert data["errors"] == [], f"{header}: {data}"
        items = {i["sku"]: i for i in client.get("/api/products/with-inventory?search=Rate IMP").json()["items"]}
        assert items["IMP031"]["gst_rate"] == 18
        assert items["IMP032"]["gst_rate"] == 18
        assert items["IMP033"]["gst_rate"] == 18

    # --- File encodings written by Excel (Issue #1083) ---

    TEMPLATE_HEADER = (
        "Item Name,Item Code,Category,Purchase Price,Selling Price,Current Stock,"
        "Reorder Level,Description,HSN Code,Unit,Tax"
    )
    TEMPLATE_ROW = "Border Cloth,ENC001,Textile,10,20,5,1,Handloom ½ metre border,8471,Pieces,18"

    def _import_bytes(self, client, data: bytes, name="products.csv"):
        res = client.post("/api/products/import-csv", files={"file": (name, data, "text/csv")})
        assert res.status_code == 200
        return res.json()

    def _assert_enc001_saved(self, client):
        items = client.get("/api/products/with-inventory?search=Border").json()["items"]
        assert [i["sku"] for i in items] == ["ENC001"]
        assert items[0]["description"] == "Handloom ½ metre border"
        assert items[0]["selling_price"] == 20

    def test_import_csv_cp1252_from_excel_windows(self, client):
        text = f"{self.TEMPLATE_HEADER}\n{self.TEMPLATE_ROW}\n"
        data = self._import_bytes(client, text.encode("cp1252"))
        assert data["errors"] == []
        assert data["created"] == 1
        self._assert_enc001_saved(client)

    def test_import_csv_cp1252_undefined_byte_does_not_refuse_file(self, client):
        # 0x81 is undefined in cp1252; only that character is replaced.
        raw = f"{self.TEMPLATE_HEADER}\n{self.TEMPLATE_ROW}\n".encode("cp1252").replace(b"Border Cloth", b"Border\x81Cloth")
        data = self._import_bytes(client, raw)
        assert data["errors"] == []
        assert data["created"] == 1

    @pytest.mark.parametrize("bom, codec", [(b"\xff\xfe", "utf-16-le"), (b"\xfe\xff", "utf-16-be")])
    def test_import_csv_utf16_tab_separated_unicode_text(self, client, bom, codec):
        header = self.TEMPLATE_HEADER.replace(",", "\t")
        row = self.TEMPLATE_ROW.replace(",", "\t")
        raw = bom + f"{header}\r\n{row}\r\n".encode(codec)
        data = self._import_bytes(client, raw)
        assert data["errors"] == []
        assert data["created"] == 1
        self._assert_enc001_saved(client)

    def test_import_csv_cp1252_tab_separated(self, client):
        text = f"{self.TEMPLATE_HEADER}\n{self.TEMPLATE_ROW}\n".replace(",", "\t")
        data = self._import_bytes(client, text.encode("cp1252"))
        assert data["errors"] == []
        assert data["created"] == 1

    @pytest.mark.parametrize("signature", [b"PK\x03\x04", b"\xd0\xcf\x11\xe0"])
    def test_import_csv_excel_file_gets_one_plain_error(self, client, signature):
        data = self._import_bytes(client, signature + b"\xea\x00\x01binary", "products.xlsx")
        assert data["created"] == 0
        assert len(data["errors"]) == 1
        error = data["errors"][0]
        assert error["row"] == 0
        assert "Save As" in error["message"] and "CSV UTF-8" in error["message"]
        assert "codec" not in error["message"].lower()

    def test_import_csv_truncated_utf16_is_plain_error(self, client):
        data = self._import_bytes(client, b"\xff\xfeI\x00t\x00e")  # odd length
        assert data["created"] == 0
        assert len(data["errors"]) == 1
        assert "codec" not in data["errors"][0]["message"].lower()

    @pytest.mark.parametrize("bom", [b"", b"\xef\xbb\xbf"])
    def test_import_csv_utf8_with_and_without_bom(self, client, bom):
        text = f"{self.TEMPLATE_HEADER}\n{self.TEMPLATE_ROW}\n"
        data = self._import_bytes(client, bom + text.encode("utf-8"))
        assert data["errors"] == []
        assert data["created"] == 1
        self._assert_enc001_saved(client)

    def test_import_csv_mixed_rows_partial_failure(self, client):
        """Rows without errors in the same file still import (Issue #556)."""
        _create_product(client, "IMP020", "Mixed Keeper", price=10, initial_quantity=4)
        csv_content = (
            "Item Name,Item Code,Selling Price,Current Stock\n"
            "Mixed New,IMP021,10,5\n"
            "Mixed Keeper,IMP020,12,ten\n"
        )
        res = client.post(
            "/api/products/import-csv",
            files={"file": ("test.csv", csv_content.encode("utf-8"), "text/csv")},
        )
        assert res.status_code == 200
        data = res.json()
        assert data["created"] == 1
        assert data["updated"] == 0
        assert data["errors"] == [{"row": 3, "message": "Invalid Current Stock for IMP020"}]
        items = {i["sku"]: i for i in client.get("/api/products/with-inventory?search=Mixed").json()["items"]}
        assert items["IMP021"]["current_stock"] == 5
        assert items["IMP020"]["current_stock"] == 4


class TestProductPurchasePriceAndReorderLevel:
    """Tests for purchase_price and reorder_level fields on products (Issue #385)."""

    def test_create_product_with_purchase_price_and_reorder_level(self, client):
        res = client.post("/api/products/", json={
            "sku": "PPR001",
            "name": "Margin Test Product",
            "price": 150.0,
            "purchase_price": 90.0,
            "reorder_level": 5.0,
            "gst_rate": 18,
            "maintain_inventory": True,
            "initial_quantity": 20,
        })
        assert res.status_code == 200

        # Fields should appear in the inventory grid
        inv_res = client.get("/api/products/with-inventory?search=Margin")
        assert inv_res.status_code == 200
        items = inv_res.json()["items"]
        assert len(items) == 1
        assert items[0]["purchase_price"] == 90.0
        assert items[0]["reorder_level"] == 5.0
        assert items[0]["selling_price"] == 150.0

    def test_update_purchase_price_via_inventory_endpoint(self, client):
        # Create with defaults
        create_res = client.post("/api/products/", json={
            "sku": "PPR002",
            "name": "Update Purchase Price",
            "price": 100.0,
            "gst_rate": 0,
            "maintain_inventory": True,
            "initial_quantity": 10,
        })
        assert create_res.status_code == 200
        product_id = create_res.json()["id"]

        # Update purchase_price via with-inventory endpoint
        update_res = client.put(f"/api/products/{product_id}/with-inventory", json={
            "purchase_price": 60.0,
        })
        assert update_res.status_code == 200
        assert update_res.json()["purchase_price"] == 60.0

        # Verify persisted
        inv_res = client.get("/api/products/with-inventory?search=Update Purchase")
        assert inv_res.status_code == 200
        item = inv_res.json()["items"][0]
        assert item["purchase_price"] == 60.0

    def test_update_reorder_level_via_inventory_endpoint(self, client):
        create_res = client.post("/api/products/", json={
            "sku": "PPR003",
            "name": "Reorder Level Test",
            "price": 50.0,
            "gst_rate": 5,
            "maintain_inventory": True,
            "initial_quantity": 0,
        })
        assert create_res.status_code == 200
        product_id = create_res.json()["id"]

        update_res = client.put(f"/api/products/{product_id}/with-inventory", json={
            "reorder_level": 10.0,
        })
        assert update_res.status_code == 200
        assert update_res.json()["reorder_level"] == 10.0

        inv_res = client.get("/api/products/with-inventory?search=Reorder Level")
        item = inv_res.json()["items"][0]
        assert item["reorder_level"] == 10.0

    def test_purchase_price_appears_in_csv_export(self, client):
        client.post("/api/products/", json={
            "sku": "PPR004",
            "name": "CSV Purchase Price",
            "price": 200.0,
            "purchase_price": 120.0,
            "reorder_level": 3.0,
            "gst_rate": 12,
            "maintain_inventory": True,
            "initial_quantity": 7,
        })

        res = client.get("/api/products/export-csv")
        assert res.status_code == 200
        content = res.text

        import csv, io
        reader = csv.DictReader(io.StringIO(content))
        headers = reader.fieldnames
        assert "Purchase Price" in headers, f"Missing 'Purchase Price' in CSV headers: {headers}"
        assert "Reorder Level" in headers, f"Missing 'Reorder Level' in CSV headers: {headers}"

        rows = {r["Item Code"]: r for r in reader}
        assert "PPR004" in rows
        assert float(rows["PPR004"]["Purchase Price"]) == 120.0
        assert float(rows["PPR004"]["Reorder Level"]) == 3.0
        assert float(rows["PPR004"]["Selling Price"]) == 200.0

    def test_csv_import_with_purchase_price_and_reorder_level(self, client):
        csv_content = (
            "Item Name,Item Code,Selling Price,Purchase Price,Reorder Level,Current Stock,Tax\n"
            "Import Margin A,PPR005,150,90,5,20,18\n"
        )
        res = client.post(
            "/api/products/import-csv",
            files={"file": ("test.csv", csv_content.encode("utf-8"), "text/csv")},
        )
        assert res.status_code == 200
        data = res.json()
        assert data["created"] == 1
        assert data["errors"] == []

        inv_res = client.get("/api/products/with-inventory?search=Import Margin")
        items = inv_res.json()["items"]
        assert len(items) == 1
        assert items[0]["purchase_price"] == 90.0
        assert items[0]["reorder_level"] == 5.0
        assert items[0]["selling_price"] == 150.0
        assert items[0]["current_stock"] == 20

    def test_default_purchase_price_and_reorder_level_are_zero(self, client):
        """Products created without purchase_price/reorder_level default to 0."""
        res = client.post("/api/products/", json={
            "sku": "PPR006",
            "name": "Default Fields Test",
            "price": 75.0,
            "gst_rate": 0,
            "maintain_inventory": True,
            "initial_quantity": 0,
        })
        assert res.status_code == 200

        inv_res = client.get("/api/products/with-inventory?search=Default Fields")
        item = inv_res.json()["items"][0]
        assert item["purchase_price"] == 0.0
        assert item["reorder_level"] == 0.0


class TestCSVExportFields:
    """Verify exported CSV contains all required fields per Issue #385."""

    def test_export_csv_has_all_required_fields(self, client):
        import csv, io
        client.post("/api/products/", json={
            "sku": "FLD001",
            "name": "Full Fields Test",
            "price": 50.0,
            "purchase_price": 30.0,
            "reorder_level": 2.0,
            "gst_rate": 18,
            "maintain_inventory": True,
            "initial_quantity": 5,
        })
        res = client.get("/api/products/export-csv")
        assert res.status_code == 200
        reader = csv.DictReader(io.StringIO(res.text))
        headers = set(reader.fieldnames or [])
        required = {"Item Name", "Item Code", "Purchase Price", "Selling Price",
                    "Current Stock", "Reorder Level", "Description", "HSN Code", "Unit", "Tax"}
        missing = required - headers
        assert not missing, f"CSV export missing fields: {missing}"


class TestCSVExportImportRoundtrip:
    def test_export_then_import_csv(self, client):
        """Export all products to CSV, then import them back — should update existing, create none."""
        _create_product(client, "RND1", "Roundtrip A", price=42, gst_rate=18, initial_quantity=3)

        # Export
        export_res = client.get("/api/products/export-csv")
        assert export_res.status_code == 200
        csv_bytes = export_res.text.encode("utf-8")

        # Import the same CSV
        import_res = client.post(
            "/api/products/import-csv",
            files={"file": ("roundtrip.csv", csv_bytes, "text/csv")},
        )
        assert import_res.status_code == 200
        data = import_res.json()
        # All should be updated, none created (since they already exist)
        assert data["created"] == 0
        assert data["errors"] == []

        # Verify product still exists with same data
        list_res = client.get("/api/products/with-inventory?search=Roundtrip")
        items = list_res.json()["items"]
        assert len(items) == 1
        assert items[0]["sku"] == "RND1"
        assert items[0]["selling_price"] == 42


class TestProductCsvFormulaSafety:
    @pytest.mark.parametrize("lead", ["=", "+", "-", "@"])
    def test_export_csv_neutralises_formula_leads_in_product_fields(self, client, lead):
        _create_product(client, "EXP-FORMULA", f'{lead}HYPERLINK("http://x","a") Evil')

        res = client.get("/api/products/export-csv")
        assert res.status_code == 200, res.text

        rows = list(csv.reader(io.StringIO(res.content.decode("utf-8-sig"))))
        names = {row[0] for row in rows[1:] if row}
        raw = f'{lead}HYPERLINK("http://x","a") Evil'
        assert f"'{raw}" in names
        assert raw not in names
