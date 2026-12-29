"""Settings > Company refuses junk in the contact fields (#1970)."""

import pytest

from tests.api.test_company_ledger_update_keeps_omitted_fields import (  # noqa: F401
    _settings_form_payload,
    _stored_company,
    company_headers,
)


@pytest.mark.parametrize(
    ("field", "value"),
    [
        ("email", "not-an-email"),
        ("email", "Shop <shop@example.com>"),
        ("phone_number", "abc-xyz"),
        ("phone_number", "12345"),
        ("phone_number", "98765+43210"),
        ("website", "javascript:alert(1)"),
        ("website", "https://"),
        ("website", "http://[bad"),
        ("website", "https://shop.example.com/a b"),
        ("name", "x" * 201),
    ],
)
def test_company_update_refuses_a_bad_contact_value(client, company_headers, field, value):  # noqa: F811
    before = _stored_company(client, company_headers)

    response = client.put("/api/company/", headers=company_headers, json=_settings_form_payload(**{field: value}))

    assert response.status_code == 422, response.text
    assert [error["loc"][-1] for error in response.json()["detail"]] == [field]
    assert _stored_company(client, company_headers) == before


@pytest.mark.parametrize(
    ("field", "value", "saved"),
    [
        ("email", " shop@example.com ", "shop@example.com"),
        ("email", "", None),
        ("phone_number", "+91 98765-43210", "+91 98765-43210"),
        ("phone_number", "(022) 2345 6789", "(022) 2345 6789"),
        ("phone_number", "", ""),
        ("website", " https://shop.example.com/about ", "https://shop.example.com/about"),
        ("website", "http://shop.example.com", "http://shop.example.com"),
        ("website", "", None),
        ("name", "x" * 200, "x" * 200),
    ],
)
def test_company_update_saves_a_good_contact_value(client, company_headers, field, value, saved):  # noqa: F811
    response = client.put("/api/company/", headers=company_headers, json=_settings_form_payload(**{field: value}))

    assert response.status_code == 200, response.text
    assert _stored_company(client, company_headers)[field] == saved
