"""The #1456 migration: the setting off for everyone, an empty list, no bill back-filled."""

import importlib.util
import uuid
from pathlib import Path

import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.exc import IntegrityError

from src.core.config import settings

MIGRATION = Path(__file__).resolve().parents[2] / "migrations" / "20261205000001_add_sales_persons.py"

pytestmark = pytest.mark.skipif(
    not settings.DATABASE_URL.startswith("postgres"),
    reason="migrations are Postgres DDL",
)


def _load():
    spec = importlib.util.spec_from_file_location(MIGRATION.stem, MIGRATION)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


@pytest.fixture
def conn():
    schema = f"sales_persons_{uuid.uuid4().hex[:10]}"
    engine = create_engine(settings.DATABASE_URL, connect_args={"options": f"-csearch_path={schema}"})
    with engine.connect() as connection:
        transaction = connection.begin()
        connection.execute(text(f'CREATE SCHEMA "{schema}"'))
        yield connection
        transaction.rollback()
    engine.dispose()


def _has_table(conn, name: str) -> bool:
    return conn.execute(text(
        "SELECT count(*) FROM information_schema.tables WHERE table_schema = current_schema() AND table_name = :n"
    ), {"n": name}).scalar() == 1


def _column(conn, table: str, column: str):
    return conn.execute(text(
        "SELECT data_type, is_nullable, column_default FROM information_schema.columns "
        "WHERE table_schema = current_schema() AND table_name = :t AND column_name = :c"
    ), {"t": table, "c": column}).first()


def test_existing_companies_and_bills_are_untouched(conn):
    conn.execute(text("CREATE TABLE company_profiles (id INTEGER PRIMARY KEY, name VARCHAR)"))
    conn.execute(text("CREATE TABLE invoices (id INTEGER PRIMARY KEY, company_id INTEGER, total_amount NUMERIC(10, 2))"))
    conn.execute(text("INSERT INTO company_profiles VALUES (7, 'Shop'), (8, 'Other')"))
    conn.execute(text("INSERT INTO invoices VALUES (1, 7, 118), (2, 8, 250)"))

    _load().up(conn)
    _load().up(conn)  # Runs twice harmlessly, as on a fresh database built from the models.

    assert _column(conn, "company_profiles", "enable_sales_persons")[:2] == ("boolean", "NO")
    assert conn.execute(text("SELECT id, name, enable_sales_persons FROM company_profiles ORDER BY id")).all() == [
        (7, "Shop", False), (8, "Other", False),
    ]
    assert _column(conn, "invoices", "sales_person_id")[:2] == ("integer", "YES")
    assert conn.execute(text("SELECT id, company_id, total_amount, sales_person_id FROM invoices ORDER BY id")).all() == [
        (1, 7, 118, None), (2, 8, 250, None),
    ]
    assert conn.execute(text("SELECT count(*) FROM sales_persons")).scalar() == 0

    # One name once per company, ignoring case; the same name in another company is fine.
    conn.execute(text("INSERT INTO sales_persons (company_id, name) VALUES (7, 'Ravi'), (8, 'ravi')"))
    assert conn.execute(text("SELECT bool_and(is_active) FROM sales_persons")).scalar() is True
    savepoint = conn.begin_nested()
    with pytest.raises(IntegrityError):
        conn.execute(text("INSERT INTO sales_persons (company_id, name) VALUES (7, 'RAVI')"))
    savepoint.rollback()

    ravi = conn.execute(text("SELECT id FROM sales_persons WHERE company_id = 7")).scalar()
    conn.execute(text("UPDATE invoices SET sales_person_id = :p WHERE id = 1"), {"p": ravi})
    savepoint = conn.begin_nested()
    with pytest.raises(IntegrityError):
        conn.execute(text("UPDATE invoices SET sales_person_id = 999 WHERE id = 2"))
    savepoint.rollback()
    assert conn.execute(text(
        "SELECT indexdef FROM pg_indexes WHERE schemaname = current_schema() AND indexname = 'ix_invoices_sales_person_id'"
    )).scalar_one().endswith("(sales_person_id)")

    _load().down(conn)
    assert not _has_table(conn, "sales_persons")
    assert _column(conn, "invoices", "sales_person_id") is None
    assert _column(conn, "company_profiles", "enable_sales_persons") is None
    assert conn.execute(text("SELECT count(*) FROM invoices")).scalar() == 2
