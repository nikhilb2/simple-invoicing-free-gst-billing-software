"""With "Include year" off a new financial year restarts at 1, but the numbers
were used last year (#1687). The counter must jump past them, not step through
them and fall back to a timestamp, and settings must show the real next number.
"""

from datetime import date

from src.models.company import CompanyProfile
from src.models.financial_year import FinancialYear
from src.models.invoice import Invoice
from src.models.invoice_series import InvoiceSeries
from src.services.series import generate_next_number, peek_next_sequence


def _setup(db, prefix="INV", suffix="", pad=3, include_year=False, other_company=False):
    company = CompanyProfile(name="A", address="")
    db.add(company)
    db.flush()
    old = FinancialYear(company_id=company.id, label="2025-26", start_date=date(2025, 4, 1),
                        end_date=date(2026, 3, 31), is_active=False)
    new = FinancialYear(company_id=company.id, label="2026-27", start_date=date(2026, 4, 1),
                        end_date=date(2027, 3, 31), is_active=True)
    db.add_all([old, new])
    db.flush()
    series = InvoiceSeries(
        company_id=company.id, voucher_type="sales", financial_year_id=new.id, prefix=prefix,
        suffix=suffix, include_year=include_year, year_format="YYYY", separator="-",
        next_sequence=1, pad_digits=pad,
    )
    db.add(series)
    db.commit()
    return company.id, new.id, series


def _use(db, company_id, numbers):
    db.bulk_save_objects([
        Invoice(invoice_number=n, company_id=company_id, total_amount=0, created_by=1)
        for n in numbers
    ])
    db.commit()


def test_three_old_bills_next_bill_is_004_and_preview_agrees(db_session):
    company_id, fy_id, series = _setup(db_session)
    _use(db_session, company_id, ["INV-001", "INV-002", "INV-003"])

    assert peek_next_sequence(db_session, series) == 4
    assert generate_next_number(db_session, "sales", fy_id, company_id=company_id) == "INV-004"
    assert series.next_sequence == 5


def test_more_than_1000_used_numbers_gives_next_free_number_not_a_timestamp(db_session):
    company_id, fy_id, series = _setup(db_session)
    _use(db_session, company_id, [f"INV-{i:03d}" for i in range(1, 1006)])

    number = generate_next_number(db_session, "sales", fy_id, company_id=company_id)
    assert number == "INV-1006"
    assert generate_next_number(db_session, "sales", fy_id, company_id=company_id) == "INV-1007"


def test_no_timestamp_fallback_for_a_configured_series(db_session):
    company_id, fy_id, series = _setup(db_session, prefix="BILL", suffix="/X")
    _use(db_session, company_id, [f"BILL-{i:03d}/X" for i in range(1, 2501)])

    assert generate_next_number(db_session, "sales", fy_id, company_id=company_id) == "BILL-2501/X"


def test_unpadded_and_padded_forms_both_count(db_session):
    company_id, fy_id, series = _setup(db_session)
    _use(db_session, company_id, ["INV-001", "INV-010", "INV-12"])

    assert generate_next_number(db_session, "sales", fy_id, company_id=company_id) == "INV-013"


def test_other_prefixes_and_other_companies_do_not_move_the_counter(db_session):
    company_id, fy_id, series = _setup(db_session)
    other = CompanyProfile(name="B", address="")
    db_session.add(other)
    db_session.commit()
    _use(db_session, company_id, ["INVX-500", "PINV-700", "INV-2025-300", "INV-ABC"])
    _use(db_session, other.id, ["INV-900"])

    assert generate_next_number(db_session, "sales", fy_id, company_id=company_id) == "INV-001"


def test_prefix_with_like_wildcards_is_matched_literally(db_session):
    company_id, fy_id, series = _setup(db_session, prefix="A_B")
    _use(db_session, company_id, ["AXB-900", "A%B-800", "A_B-001", "A_B-005"])

    assert generate_next_number(db_session, "sales", fy_id, company_id=company_id) == "A_B-006"


def test_stored_counter_ahead_of_used_numbers_is_kept(db_session):
    company_id, fy_id, series = _setup(db_session)
    series.next_sequence = 50
    db_session.commit()
    _use(db_session, company_id, ["INV-001"])

    assert peek_next_sequence(db_session, series) == 50
    assert generate_next_number(db_session, "sales", fy_id, company_id=company_id) == "INV-050"


def test_ten_digit_timestamp_numbers_are_ignored(db_session):
    # The old fallback issued INV-<unix time>; following it would push the counter
    # past 999,999,999 and settings could no longer be saved (#1694 review).
    company_id, fy_id, series = _setup(db_session)
    _use(db_session, company_id, ["INV-001", "INV-002", "INV-003", "INV-1796904638"])

    assert peek_next_sequence(db_session, series) == 4
    assert generate_next_number(db_session, "sales", fy_id, company_id=company_id) == "INV-004"


def test_nine_digit_numbers_still_count(db_session):
    company_id, fy_id, series = _setup(db_session)
    _use(db_session, company_id, ["INV-001", "INV-123456789"])

    assert peek_next_sequence(db_session, series) == 123456790


def test_free_stored_counter_skips_the_highest_number_lookup(db_session, monkeypatch):
    import src.services.series as series_service

    company_id, fy_id, series = _setup(db_session)
    series.next_sequence = 4
    db_session.commit()
    _use(db_session, company_id, ["INV-001", "INV-002", "INV-003"])

    def must_not_run(*args, **kwargs):
        raise AssertionError("looked up the highest number although the stored one is free")

    monkeypatch.setattr(series_service, "_highest_used_sequence", must_not_run)
    assert peek_next_sequence(db_session, series) == 4
    assert generate_next_number(db_session, "sales", fy_id, company_id=company_id) == "INV-004"
