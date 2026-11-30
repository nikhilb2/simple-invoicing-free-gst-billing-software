"""The #1225 migration: three empty columns and an index; no existing invoice repeats."""

import importlib.util
import uuid
from pathlib import Path

import pytest
from sqlalchemy import create_engine, text

from src.core.config import settings

MIGRATION = Path(__file__).resolve().parents[2] / "migrations" / "20261130000001_invoice_repeat_monthly.py"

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
    schema = f"repeat_{uuid.uuid4().hex[:10]}"
    engine = create_engine(settings.DATABASE_URL, connect_args={"options": f"-csearch_path={schema}"})
    with engine.connect() as connection:
        transaction = connection.begin()
        connection.execute(text(f'CREATE SCHEMA "{schema}"'))
        yield connection
        transaction.rollback()
    engine.dispose()


def _columns(conn) -> dict:
    return dict(conn.execute(text(
        "SELECT column_name, data_type FROM information_schema.columns "
        "WHERE table_schema = current_schema() AND table_name = 'invoices' AND column_name LIKE 'repeat_%'"
    )).all())


def test_existing_invoices_get_empty_columns_and_nothing_else_changes(conn):
    conn.execute(text("CREATE TABLE invoices (id INTEGER PRIMARY KEY, company_id INTEGER, total_amount NUMERIC(10, 2))"))
    conn.execute(text("INSERT INTO invoices VALUES (1, 7, 118), (2, 7, 250)"))

    _load().up(conn)
    _load().up(conn)  # Runs twice harmlessly, as on a fresh database built from the models.

    assert _columns(conn) == {"repeat_day": "smallint", "repeat_until": "date", "repeat_next_date": "date"}
    assert conn.execute(text(
        "SELECT id, company_id, total_amount, repeat_day, repeat_until, repeat_next_date FROM invoices ORDER BY id"
    )).all() == [(1, 7, 118, None, None, None), (2, 7, 250, None, None, None)]
    assert conn.execute(text(
        "SELECT indexdef FROM pg_indexes WHERE schemaname = current_schema() "
        "AND indexname = 'ix_invoices_company_repeat_next_date'"
    )).scalar_one().endswith("(company_id, repeat_next_date)")

    _load().down(conn)
    assert _columns(conn) == {}
