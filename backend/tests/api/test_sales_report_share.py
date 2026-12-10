"""Share a Sales by person report on WhatsApp (#1551, PR 5).

The link is fixed to one sales person, a period and a filter. Only an admin or a
manager makes, lists or revokes it. The public page shows that person's bills and
nothing else: no other sales person, no customer phone, no amount in the preview.
"""

from datetime import date

import pytest

from src.api.routes.public_share import reset_rate_limits
from src.models.company import CompanyProfile
from src.models.share_link import ShareLink
from src.models.user import UserRole
from src.services import sales_report_share
from src.services.company_access import add_membership
from tests.api import test_tenant_isolation as iso
from tests.api.test_sales_persons import (  # noqa: F401 -- fixtures and helpers
    _ok,
    _person,
    _receipt,
    _sale,
    company,
    plain_parts,
    two_shops,
)
from tests.api.test_tenant_isolation import act_as, shared_hosting  # noqa: F401 -- fixtures


@pytest.fixture(autouse=True)
def _clean_rate_limits():
    reset_rate_limits()
    yield
    reset_rate_limits()


def _link(client, person_id, status="unpaid", date_from="2026-12-01", date_to="2026-12-07", headers=None):
    body = {"resource_type": "sales_report", "resource_id": person_id, "from_date": date_from, "to_date": date_to}
    if status is not None:
        body["status"] = status
    return client.post("/api/share/", json=body, headers=headers or {})


@pytest.fixture
def ravi_with_bills(client, plain_parts):
    """Ravi has three bills (one part paid, one paid); Sita has one."""
    ledger, _ = plain_parts
    ravi, sita = _person(client, "Ravi Kumar"), _person(client, "Sita Rao")
    late = _sale(client, plain_parts, 300, "2026-12-05", ravi["id"])
    early = _sale(client, plain_parts, 1000, "2026-12-02", ravi["id"])
    paid = _sale(client, plain_parts, 200, "2026-12-03", ravi["id"])
    _sale(client, plain_parts, 777, "2026-12-04", sita["id"])
    _receipt(client, ledger, [{"invoice_id": early["id"], "allocated_amount": 400}], day="2026-12-06")
    _receipt(client, ledger, [{"invoice_id": paid["id"], "allocated_amount": 200}], day="2026-12-06")
    return ravi, sita, early, late, paid


def test_the_link_is_fixed_to_the_dates_and_the_filter_and_is_reused(client, ravi_with_bills):
    ravi = ravi_with_bills[0]
    first = _ok(_link(client, ravi["id"], "unpaid"))
    assert (first["resource_type"], first["from_date"], first["to_date"], first["status_filter"]) == (
        "sales_report", "2026-12-01", "2026-12-07", "unpaid",
    )
    assert _ok(_link(client, ravi["id"], "unpaid"))["token"] == first["token"]
    # Another filter or another range is another link.
    assert _ok(_link(client, ravi["id"], "all"))["token"] != first["token"]
    assert _ok(_link(client, ravi["id"], "unpaid", date_to="2026-12-08"))["token"] != first["token"]
    # Left out means All.
    assert _ok(_link(client, ravi["id"], None))["status_filter"] == "all"


def test_a_report_link_needs_both_dates_and_a_real_sales_person(client, ravi_with_bills):
    ravi = ravi_with_bills[0]
    body = {"resource_type": "sales_report", "resource_id": ravi["id"], "from_date": "2026-12-01"}
    assert client.post("/api/share/", json=body).status_code == 400
    assert _link(client, ravi["id"], date_from="2026-12-08", date_to="2026-12-01").status_code == 400
    assert _link(client, 99999).status_code == 404
    assert client.post("/api/share/", json={**body, "to_date": "2026-12-07", "status": "part"}).status_code == 422


def test_the_page_lists_only_that_persons_bills_oldest_first_for_the_filter(client, ravi_with_bills):
    ravi, sita, early, late, paid = ravi_with_bills
    token = _ok(_link(client, ravi["id"], "unpaid"))["token"]

    page = client.get(f"/s/{token}")
    assert page.status_code == 200
    text = page.text
    assert "Sales report for Ravi Kumar" in text
    assert "Unpaid bills, including part paid" in text
    assert "01 Dec 2026 – 07 Dec 2026" in text
    # Unpaid = still due: the two unpaid bills, the settled one is left out.
    assert early["invoice_number"] in text and late["invoice_number"] in text
    assert paid["invoice_number"] not in text
    assert text.index(early["invoice_number"]) < text.index(late["invoice_number"])
    # Part paid shows its own chip and what is due.
    assert "Part paid" in text and "600.00 due" in text
    assert "Figures are current as of" in text
    # Nothing about anyone else, and nothing that links into the app.
    assert "Sita Rao" not in text and "777" not in text
    assert "9876543210" not in text and "Pune" not in text
    assert "/invoices-view" not in text


def test_the_page_follows_a_payment_recorded_later(client, ravi_with_bills, plain_parts):
    ravi, _, early, late, _ = ravi_with_bills
    token = _ok(_link(client, ravi["id"], "unpaid"))["token"]
    assert "300.00 due" in client.get(f"/s/{token}").text
    _receipt(client, plain_parts[0], [{"invoice_id": late["id"], "allocated_amount": 300}], day="2026-12-07")
    after = client.get(f"/s/{token}").text
    assert "300.00 due" not in after


def test_the_preview_card_names_the_period_and_has_no_amount(client, ravi_with_bills):
    ravi = ravi_with_bills[0]
    token = _ok(_link(client, ravi["id"], "unpaid"))["token"]
    page = client.get(f"/s/{token}").text
    assert 'property="og:title" content="Sales report for Ravi Kumar' in page
    assert 'property="og:description" content="1 Dec 2026 to 7 Dec 2026 · Unpaid bills"' in page
    description = page.split('property="og:description" content="', 1)[1].split('"', 1)[0]
    assert "₹" not in description and not any(ch.isdigit() for ch in description.replace("1 Dec 2026 to 7 Dec 2026", ""))


def test_an_empty_filter_says_so(client, ravi_with_bills):
    sita = ravi_with_bills[1]
    token = _ok(_link(client, sita["id"], "paid"))["token"]
    page = client.get(f"/s/{token}")
    assert page.status_code == 200
    assert "No bills for Sita Rao in this period." in page.text


def test_a_long_report_shows_the_latest_bills_oldest_to_newest(client, ravi_with_bills, monkeypatch):
    ravi, _, early, late, paid = ravi_with_bills
    monkeypatch.setattr(sales_report_share, "MAX_BILLS", 2)
    token = _ok(_link(client, ravi["id"], "all"))["token"]
    text = client.get(f"/s/{token}").text
    # Three bills: the oldest drops out; the other two stay in date order.
    assert early["invoice_number"] not in text
    assert text.index(paid["invoice_number"]) < text.index(late["invoice_number"])
    assert "Showing the latest 2 of 3 bills. The PDF has all of them." in text


def _pdf_text(response) -> str:
    from io import BytesIO

    from pypdf import PdfReader

    assert response.status_code == 200, response.text
    assert response.headers["content-type"] == "application/pdf"
    assert response.content.startswith(b"%PDF")
    pages = PdfReader(BytesIO(response.content)).pages
    return " ".join(" ".join(page.extract_text().split()) for page in pages)


def test_the_page_has_a_download_pdf_button_without_the_file_name(client, ravi_with_bills):
    token = _ok(_link(client, ravi_with_bills[0]["id"], "unpaid"))["token"]
    page = client.get(f"/s/{token}").text
    assert "Download PDF" in page
    assert f'href="/s/{token}/pdf?download=1"' in page
    # The download names itself; the long name is not printed under the button.
    assert "sales-report-ravi-kumar-2026-12-01-to-2026-12-07-unpaid.pdf" not in page
    # Still no embedded document preview for a report.
    assert client.get(f"/s/{token}/document.html").status_code == 404


def test_the_public_pdf_is_the_persons_report_for_the_links_dates_and_filter(client, ravi_with_bills):
    ravi, sita, early, late, paid = ravi_with_bills
    token = _ok(_link(client, ravi["id"], "unpaid"))["token"]

    response = client.get(f"/s/{token}/pdf?download=1")
    text = _pdf_text(response)
    assert "attachment" in response.headers["content-disposition"]
    assert "sales-report-ravi-kumar-2026-12-01-to-2026-12-07-unpaid.pdf" in response.headers["content-disposition"]
    assert "Sales report" in text and "Ravi Kumar" in text
    assert "Unpaid bills only" in text
    # The unpaid filter: the settled bill is left out, nobody else's bill is in.
    assert early["invoice_number"] in text and late["invoice_number"] in text
    assert paid["invoice_number"] not in text
    assert "Sita Rao" not in text and "777" not in text
    # Opened without ?download=1 it shows in the browser.
    assert "inline" in client.get(f"/s/{token}/pdf").headers["content-disposition"]


def test_the_public_pdf_follows_each_links_own_filter(client, ravi_with_bills):
    ravi, _, early, late, paid = ravi_with_bills
    paid_token = _ok(_link(client, ravi["id"], "paid"))["token"]
    all_token = _ok(_link(client, ravi["id"], "all"))["token"]

    paid_text = _pdf_text(client.get(f"/s/{paid_token}/pdf"))
    assert "Paid bills only" in paid_text
    assert paid["invoice_number"] in paid_text
    assert early["invoice_number"] not in paid_text and late["invoice_number"] not in paid_text

    all_text = _pdf_text(client.get(f"/s/{all_token}/pdf"))
    assert "All bills" in all_text
    assert all(bill["invoice_number"] in all_text for bill in (early, late, paid))


def test_the_pdf_has_every_bill_when_the_page_shows_only_the_latest(client, ravi_with_bills, monkeypatch):
    ravi, _, early, late, paid = ravi_with_bills
    monkeypatch.setattr(sales_report_share, "MAX_BILLS", 2)
    token = _ok(_link(client, ravi["id"], "all"))["token"]
    page = client.get(f"/s/{token}").text
    assert early["invoice_number"] not in page
    assert "The PDF has all of them." in page
    text = _pdf_text(client.get(f"/s/{token}/pdf"))
    assert all(bill["invoice_number"] in text for bill in (early, late, paid))


def test_the_public_pdf_is_refused_once_the_link_is_revoked(client, ravi_with_bills):
    link = _ok(_link(client, ravi_with_bills[0]["id"]))
    assert client.get(f"/s/{link['token']}/pdf").status_code == 200
    assert client.delete(f"/api/share/{link['id']}").status_code == 204
    assert client.get(f"/s/{link['token']}/pdf").status_code == 404
    assert client.get(f"/s/{link['token']}/pdf?download=1").status_code == 404


def test_the_public_pdf_is_refused_when_share_links_are_off_or_the_person_is_gone(
    client, db_session, ravi_with_bills, monkeypatch
):
    from src.core.config import settings
    from src.models.sales_person import SalesPerson

    ravi = ravi_with_bills[0]
    token = _ok(_link(client, ravi["id"]))["token"]
    monkeypatch.setattr(settings, "SHARE_LINKS_ENABLED", False)
    assert client.get(f"/s/{token}/pdf").status_code == 404
    monkeypatch.setattr(settings, "SHARE_LINKS_ENABLED", True)
    db_session.query(SalesPerson).filter(SalesPerson.id == ravi["id"]).delete()
    db_session.commit()
    assert client.get(f"/s/{token}/pdf").status_code == 404


def test_the_public_pdf_reads_only_the_links_own_company(client, db_session, two_shops, act_as):
    """A link row naming another company's sales person draws nothing from it."""
    import secrets

    alice, bob, alpha, beta, parts, alices_person, bobs_person = two_shops
    _sale(client, parts, 4321, "2026-12-02", alices_person["id"])
    own = _ok(_link(client, alices_person["id"], "all", headers=iso._headers(alpha)))
    text = _pdf_text(client.get(f"/s/{own['token']}/pdf"))
    assert "Alices Seller" in text and "Alpha Traders" in text

    # A forged row: Beta's company, Alpha's sales person.
    forged = ShareLink(
        company_id=beta,
        token=secrets.token_urlsafe(24),
        resource_type="sales_report",
        resource_id=alices_person["id"],
        from_date=date(2026, 12, 1),
        to_date=date(2026, 12, 7),
        status_filter="all",
        view_count=0,
    )
    db_session.add(forged)
    db_session.commit()
    assert client.get(f"/s/{forged.token}/pdf").status_code == 404
    assert client.get(f"/s/{forged.token}").status_code == 404


def test_a_revoked_link_stops_working(client, ravi_with_bills):
    link = _ok(_link(client, ravi_with_bills[0]["id"]))
    assert client.get(f"/s/{link['token']}").status_code == 200
    assert client.delete(f"/api/share/{link['id']}").status_code == 204
    assert client.get(f"/s/{link['token']}").status_code == 404


def test_a_deleted_sales_person_row_is_a_dead_link_not_an_error(client, db_session, ravi_with_bills):
    from src.models.sales_person import SalesPerson

    ravi = ravi_with_bills[0]
    token = _ok(_link(client, ravi["id"]))["token"]
    db_session.query(SalesPerson).filter(SalesPerson.id == ravi["id"]).delete()
    db_session.commit()
    assert client.get(f"/s/{token}").status_code == 404


@pytest.mark.parametrize("role, allowed", [(UserRole.admin, True), (UserRole.manager, True), (UserRole.staff, False)])
def test_only_admin_and_manager_make_list_and_revoke_a_report_link(
    client, db_session, two_shops, act_as, role, allowed
):
    alice, bob, alpha, beta, parts, alices_person, bobs_person = two_shops
    headers = iso._headers(alpha)

    # Alice (admin) has a live link already.
    existing = _ok(_link(client, alices_person["id"], "all", headers=headers))

    add_membership(db_session, bob, db_session.get(CompanyProfile, alpha), role)
    db_session.commit()
    act_as(bob)

    made = _link(client, alices_person["id"], "unpaid", headers=headers)
    listed = client.get("/api/share/", params={"resource_type": "sales_report"}, headers=headers)
    everything = client.get("/api/share/", headers=headers)
    revoked = client.delete(f"/api/share/{existing['id']}", headers=headers)

    if allowed:
        assert (made.status_code, listed.status_code, revoked.status_code) == (200, 200, 204)
        assert [row["resource_type"] for row in everything.json()] == ["sales_report", "sales_report"]
    else:
        assert made.status_code == 403, made.text
        assert revoked.status_code == 403, revoked.text
        # Staff never see the links, asked for or not, and the link is still live.
        assert listed.json() == [] and everything.json() == []
        act_as(alice)
        assert client.get(f"/s/{existing['token']}").status_code == 200


def test_another_companys_sales_person_cannot_be_shared(client, two_shops, act_as):
    alice, bob, alpha, beta, parts, alices_person, bobs_person = two_shops
    act_as(bob)
    assert _link(client, alices_person["id"], headers=iso._headers(beta)).status_code == 404


def test_other_documents_are_not_gated_by_the_report_rule(client, db_session, two_shops, act_as):
    """Staff still share invoices, statements and the like, as before."""
    alice, bob, alpha, beta, parts, alices_person, bobs_person = two_shops
    add_membership(db_session, bob, db_session.get(CompanyProfile, alpha), UserRole.staff)
    db_session.commit()
    act_as(bob)
    body = {"resource_type": "ledger_statement", "resource_id": parts[0], "from_date": "2026-04-01", "to_date": "2026-06-30"}
    assert client.post("/api/share/", json=body, headers=iso._headers(alpha)).status_code == 200


def test_deactivating_a_sales_person_revokes_their_report_links_only(client, ravi_with_bills):
    ravi, sita = ravi_with_bills[0], ravi_with_bills[1]
    unpaid = _ok(_link(client, ravi["id"], "unpaid"))
    everything = _ok(_link(client, ravi["id"], "all"))
    sitas = _ok(_link(client, sita["id"], "all"))
    assert client.get(f"/s/{unpaid['token']}").status_code == 200

    # A save that leaves them active changes nothing.
    assert client.put(f"/api/sales-persons/{ravi['id']}", json={"phone": "9800000000"}).status_code == 200
    assert client.get(f"/s/{unpaid['token']}").status_code == 200

    assert client.put(f"/api/sales-persons/{ravi['id']}", json={"is_active": False}).status_code == 200
    for link in (unpaid, everything):
        assert client.get(f"/s/{link['token']}").status_code == 404
        assert client.get(f"/s/{link['token']}/pdf").status_code == 404
    assert client.get("/api/share/", params={"resource_type": "sales_report", "resource_id": ravi["id"]}).json() == []
    # Another person's link is untouched.
    assert client.get(f"/s/{sitas['token']}").status_code == 200


def test_deactivating_in_one_company_leaves_another_companys_links(client, db_session, two_shops):
    alice, bob, alpha, beta, parts, alices_person, bobs_person = two_shops
    mine = _ok(_link(client, alices_person["id"], "all", headers=iso._headers(alpha)))
    # A link in the other company that happens to point at the same id number.
    other = ShareLink(company_id=beta, token="beta-same-id", resource_type="sales_report",
                      resource_id=alices_person["id"], status_filter="all")
    db_session.add(other)
    db_session.commit()

    resp = client.put(f"/api/sales-persons/{alices_person['id']}", json={"is_active": False}, headers=iso._headers(alpha))
    assert resp.status_code == 200, resp.text
    db_session.expire_all()
    assert client.get(f"/s/{mine['token']}").status_code == 404
    assert db_session.query(ShareLink).filter(ShareLink.token == "beta-same-id").one().revoked_at is None


def test_a_cancelled_bill_stays_off_the_page_and_the_pdf(client, ravi_with_bills):
    ravi, _, early, late, paid = ravi_with_bills
    token = _ok(_link(client, ravi["id"], "all"))["token"]
    assert late["invoice_number"] in client.get(f"/s/{token}").text

    assert client.delete(f"/api/invoices/{late['id']}").status_code == 200
    page = client.get(f"/s/{token}").text
    pdf = _pdf_text(client.get(f"/s/{token}/pdf"))
    assert late["invoice_number"] not in page and late["invoice_number"] not in pdf
    assert early["invoice_number"] in page and early["invoice_number"] in pdf


def test_the_truncation_note_sits_under_the_bill_count_and_received_does_not_split(client, ravi_with_bills, monkeypatch):
    ravi = ravi_with_bills[0]
    monkeypatch.setattr(sales_report_share, "MAX_BILLS", 2)
    text = client.get(f"/s/{_ok(_link(client, ravi['id'], 'all'))['token']}").text
    assert text.index("Showing the latest 2 of 3 bills") < text.index('class="recap-bills"')
    assert "Received&nbsp;" in text and "Received " not in text
