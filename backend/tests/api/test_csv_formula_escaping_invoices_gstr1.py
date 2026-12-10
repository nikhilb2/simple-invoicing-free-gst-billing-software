"""Formula-injection escaping in the invoices CSV and the GSTR-1 CSV (#1273)."""

import csv
import json
from io import StringIO

import pytest

from tests.api.test_gstr1_filing_edges import (
    _in_period,
    _note,
    _period,
    _sale,
    seller,  # noqa: F401  (fixture)
)
from tests.api.test_product_performance import _create_ledger, _create_product

LEADS = ["=", "+", "-", "@"]


def _rows(response):
    assert response.status_code == 200, response.text
    return list(csv.reader(StringIO(response.content.decode("utf-8-sig"))))


@pytest.mark.parametrize("lead", LEADS)
def test_invoices_csv_escapes_party_name(client, seller, lead):  # noqa: F811
    name = f"{lead}Gupta Supplier"
    ledger = _create_ledger(client, name)
    _sale(client, ledger, _create_product(client, "INV-CSV", "Widget", hsn_sac="8471"))

    rows = _rows(client.get("/api/invoices/export"))
    assert rows[1][3] == "'" + name
    # numeric cells stay plain numbers
    assert float(rows[1][5]) > 0 and not rows[1][5].startswith("'")


@pytest.mark.parametrize("lead", LEADS)
def test_gstr1_csv_escapes_party_name_on_bills_and_credit_notes(client, seller, lead):  # noqa: F811
    name = f"{lead}Gupta Supplier"
    ledger = _create_ledger(client, name)
    sale = _sale(client, ledger, _create_product(client, "G1-CSV", "Widget", hsn_sac="8471"))
    _note(client, [sale])

    rows = _rows(client.get("/api/ledgers/tax-ledger/gstr1/export-csv", params=_period()))
    data = rows[1:]
    bills = [r for r in data if "credit note" not in r[0] and r[0] != ""]
    notes = [r for r in data if r[2].startswith("CN") or float(r[6]) < 0]
    assert bills and notes
    for row in bills + notes:
        assert row[3] == "'" + name
    # Credit-note amounts are negative numbers and must stay plain numbers.
    for row in notes:
        assert row[6].startswith("-")  # taxable value
        for cell in row[6:11]:
            assert not cell.startswith("'")
            assert float(cell) <= 0


def test_gstr1_json_is_not_escaped(client, seller):  # noqa: F811
    ledger = _create_ledger(client, "=Gupta Supplier")
    _sale(client, ledger, _create_product(client, "G1-JSON", "Widget", hsn_sac="8471"))
    response = client.get("/api/ledgers/tax-ledger/gstr1/export-json", params=_period())
    assert response.status_code == 200
    assert "'=Gupta" not in json.dumps(json.loads(response.content))
