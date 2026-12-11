"""Email a sales person their Sales by person report as a PDF (#1551, PR 6).

Only an admin or a manager sends it, by hand, to the person's saved email or one
typed in the dialog. It goes through the app's own mail service, so it is in the
email log and counts towards the company's daily email limit. Nothing real is
sent: the platform relay is replaced by a list.
"""

from datetime import date

import pytest

from src.api.routes.email import sales_report_email_subject
from src.core.config import settings
from src.core.currency import format_currency
from src.models.company import CompanyProfile
from src.models.email_log import EmailLog
from src.models.user import UserRole
from src.services import platform_mail
from src.services.company_access import add_membership
from tests.api import test_tenant_isolation as iso
from tests.api.test_sales_persons import (  # noqa: F401 -- fixtures and helpers
    _ok,
    _person,
    _receipt,
    _sale,
    company,
    two_shops,
)
from tests.api.test_tenant_isolation import act_as, shared_hosting  # noqa: F401 -- fixtures

SAVED_EMAIL = "ravi.kumar@example.com"


@pytest.fixture
def relay(monkeypatch, shared_hosting):  # noqa: F811 -- the imported fixture
    """The shared host's relay, caught: every message that would have gone out."""
    sent = []
    monkeypatch.setattr(settings, "PLATFORM_SMTP_HOST", "smtp-relay.example.com")
    monkeypatch.setattr(settings, "PLATFORM_SMTP_FROM_EMAIL", "no-reply@host.example")
    monkeypatch.setattr(settings, "PLATFORM_SMTP_FROM_NAME", "Simple Invoicing")
    monkeypatch.setattr(platform_mail, "_deliver", sent.append)
    return sent


@pytest.fixture
def shop(client, two_shops, relay):  # noqa: F811 -- the imported fixture
    """Alpha's sales person has an email and three bills (one part paid); another person has one."""
    alice, bob, alpha, beta, parts, person, bobs_person = two_shops
    headers = iso._headers(alpha)
    _ok(client.put(f"/api/sales-persons/{person['id']}", json={"email": SAVED_EMAIL}, headers=headers))
    other = _person(client, "Sita Rao")
    early = _sale(client, parts, 1000, "2026-12-02", person["id"])
    late = _sale(client, parts, 300, "2026-12-05", person["id"])
    paid = _sale(client, parts, 200, "2026-12-03", person["id"])
    _sale(client, parts, 777, "2026-12-04", other["id"])
    _receipt(client, parts[0], [{"invoice_id": early["id"], "allocated_amount": 400}], day="2026-12-06")
    _receipt(client, parts[0], [{"invoice_id": paid["id"], "allocated_amount": paid["total_amount"]}], day="2026-12-06")
    return {
        "alice": alice, "bob": bob, "alpha": alpha, "beta": beta, "headers": headers,
        "person": person, "other": other, "bills": (early, late, paid), "bobs_person": bobs_person,
    }


def _send(client, person_id, headers, **body):
    payload = {"from_date": "2026-12-01", "to_date": "2026-12-07", "status": "unpaid", **body}
    return client.post(f"/api/email/sales-report/{person_id}", json=payload, headers=headers)


def _parts(message):
    body = None
    attachments = []
    for part in message.walk():
        if part.get_content_type() == "text/html":
            body = part.get_payload(decode=True).decode()
        elif part.get_filename():
            attachments.append((part.get_filename(), part.get_payload(decode=True)))
    return body, attachments


def _logs(db_session):
    return db_session.query(EmailLog).order_by(EmailLog.id).all()


def test_admin_emails_the_pdf_to_the_saved_email_and_it_is_logged(client, db_session, shop, relay):
    response = _send(client, shop["person"]["id"], shop["headers"])

    assert response.status_code == 200, response.text
    assert len(relay) == 1
    message = relay[0]
    assert message["To"] == SAVED_EMAIL
    assert message["Subject"] == "Sales report from Alpha Traders: 1 Dec 2026 to 7 Dec 2026 (unpaid bills)"
    body, attachments = _parts(message)
    [(filename, pdf)] = attachments
    assert filename == "sales-report-alices-seller-2026-12-01-to-2026-12-07-unpaid.pdf"
    assert pdf.startswith(b"%PDF")

    assert "Hi <strong>Alices Seller</strong>," in body
    assert "for 1 Dec 2026 to 7 Dec 2026 (unpaid bills only). The PDF is attached." in body
    assert "If anything looks wrong, reply to this email." in body
    # Only the two unpaid bills count: the paid one and the other person's are left out.
    early, late, _ = shop["bills"]
    due = early["total_amount"] - 400 + late["total_amount"]
    assert f"{format_currency(due, 'INR')}</p>" in body
    assert "Sita Rao" not in body
    assert "9876543210" not in body and "/invoices-view" not in body

    [log] = _logs(db_session)
    assert (log.email_type, log.reference_id, log.status, log.to_email) == (
        "sales_report", shop["person"]["id"], "sent", SAVED_EMAIL,
    )
    assert log.company_id == shop["alpha"]
    assert log.sent_by_user_id == shop["alice"].id
    history = _ok(client.get("/api/email-logs/", params={"email_type": "sales_report"}, headers=shop["headers"]))
    assert [row["reference_id"] for row in history["items"]] == [shop["person"]["id"]]


def test_the_typed_address_wins_over_the_saved_one_and_cc_and_message_go_along(client, db_session, shop, relay):
    response = _send(
        client, shop["person"]["id"], shop["headers"],
        to=" other@example.com ", cc="boss@example.com", subject="December", message="Please check the unpaid ones.",
    )

    assert response.status_code == 200, response.text
    message = relay[0]
    assert (message["To"], message["Cc"], message["Subject"]) == ("other@example.com", "boss@example.com", "December")
    body, _ = _parts(message)
    assert "Please check the unpaid ones." in body
    assert body.index("Please check the unpaid ones.") < body.index("Here is your sales report")
    [log] = _logs(db_session)
    assert (log.to_email, log.cc) == ("other@example.com", "boss@example.com")


def test_all_bills_has_no_filter_words(client, shop, relay):
    assert _send(client, shop["person"]["id"], shop["headers"], status="all").status_code == 200
    message = relay[0]
    assert message["Subject"] == "Sales report from Alpha Traders: 1 Dec 2026 to 7 Dec 2026"
    body, [(filename, _)] = _parts(message)
    assert "for 1 Dec 2026 to 7 Dec 2026. The PDF is attached." in body
    assert filename == "sales-report-alices-seller-2026-12-01-to-2026-12-07.pdf"


def test_no_saved_email_and_none_typed_is_refused_and_nothing_is_logged(client, db_session, shop, relay):
    headers = shop["headers"]
    _ok(client.put(f"/api/sales-persons/{shop['person']['id']}", json={"email": None}, headers=headers))

    response = _send(client, shop["person"]["id"], headers, to="  ")

    assert response.status_code == 400
    assert "No recipient email address" in response.json()["detail"]
    assert relay == [] and _logs(db_session) == []


@pytest.mark.parametrize("role, allowed", [(UserRole.admin, True), (UserRole.manager, True), (UserRole.staff, False)])
def test_only_admin_and_manager_can_send(client, db_session, shop, act_as, relay, role, allowed):  # noqa: F811
    add_membership(db_session, shop["bob"], db_session.get(CompanyProfile, shop["alpha"]), role)
    db_session.commit()
    act_as(shop["bob"])

    response = _send(client, shop["person"]["id"], shop["headers"])

    if allowed:
        assert response.status_code == 200, response.text
        assert len(relay) == 1 and _logs(db_session)[0].sent_by_user_id == shop["bob"].id
    else:
        assert response.status_code == 403, response.text
        assert relay == [] and _logs(db_session) == []


def test_another_companys_sales_person_cannot_be_emailed(client, db_session, shop, act_as, relay):  # noqa: F811
    act_as(shop["bob"])
    # Bob is admin of Beta, but the person belongs to Alpha.
    response = _send(client, shop["person"]["id"], iso._headers(shop["beta"]), to="bob@beta.example")

    assert response.status_code == 404
    assert relay == [] and _logs(db_session) == []


def test_the_daily_email_limit_refuses_the_send(client, db_session, shop, relay, monkeypatch):
    monkeypatch.setattr(settings, "TENANT_EMAIL_DAILY_LIMIT", 1)
    assert _send(client, shop["person"]["id"], shop["headers"]).status_code == 200

    refused = _send(client, shop["person"]["id"], shop["headers"])

    assert refused.status_code == 400
    assert "Daily email limit" in refused.json()["detail"]
    assert len(relay) == 1
    assert [log.status for log in _logs(db_session)] == ["sent"]


def test_reversed_dates_are_refused(client, db_session, shop, relay):
    response = _send(client, shop["person"]["id"], shop["headers"], from_date="2026-12-08")
    assert response.status_code == 400
    assert relay == [] and _logs(db_session) == []


def test_an_unknown_filter_is_refused(client, shop, relay):
    assert _send(client, shop["person"]["id"], shop["headers"], status="part").status_code == 422
    assert relay == []


def test_the_default_subject():
    assert sales_report_email_subject("Sharma  Traders", date(2026, 12, 1), date(2026, 12, 7), "paid") == (
        "Sales report from Sharma Traders: 1 Dec 2026 to 7 Dec 2026 (paid bills)"
    )
    assert sales_report_email_subject(None, date(2026, 11, 10), date(2026, 12, 7), "all") == (
        "Sales report: 10 Nov 2026 to 7 Dec 2026"
    )
