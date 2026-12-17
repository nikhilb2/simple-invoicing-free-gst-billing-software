"""The #1815 migration: one empty column on customers, nothing else touched, and removed again by down()."""

import importlib.util
import uuid
from pathlib import Path

import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.exc import IntegrityError

from src.core.config import settings

MIGRATION = Path(__file__).resolve().parents[2] / "migrations" / "20261217000001_add_last_sales_person_to_buyers.py"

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
    schema = f"last_sp_{uuid.uuid4().hex[:10]}"
    engine = create_engine(settings.DATABASE_URL, connect_args={"options": f"-csearch_path={schema}"})
    with engine.connect() as connection:
        transaction = connection.begin()
        connection.execute(text(f'CREATE SCHEMA "{schema}"'))
        yield connection
        transaction.rollback()
    engine.dispose()


def _column(conn):
    return conn.execute(text(
        "SELECT data_type, is_nullable, column_default FROM information_schema.columns "
        "WHERE table_schema = current_schema() AND table_name = 'buyers' AND column_name = 'last_sales_person_id'"
    )).first()


def test_existing_customers_keep_working_with_no_person(conn):
    conn.execute(text("CREATE TABLE sales_persons (id INTEGER PRIMARY KEY, name VARCHAR)"))
    conn.execute(text("CREATE TABLE buyers (id INTEGER PRIMARY KEY, company_id INTEGER, name VARCHAR)"))
    conn.execute(text("INSERT INTO sales_persons VALUES (5, 'A')"))
    conn.execute(text("INSERT INTO buyers VALUES (1, 7, 'Xyz'), (2, 8, 'ABC')"))

    _load().up(conn)
    _load().up(conn)  # Runs twice harmlessly, as on a fresh database built from the models.

    assert _column(conn) == ("integer", "YES", None)
    rows = "SELECT id, company_id, name, last_sales_person_id FROM buyers ORDER BY id"
    assert conn.execute(text(rows)).all() == [(1, 7, "Xyz", None), (2, 8, "ABC", None)]

    # Only a person that exists, and deleting them empties it rather than failing.
    savepoint = conn.begin_nested()
    with pytest.raises(IntegrityError):
        conn.execute(text("UPDATE buyers SET last_sales_person_id = 999 WHERE id = 1"))
    savepoint.rollback()
    conn.execute(text("UPDATE buyers SET last_sales_person_id = 5 WHERE id = 1"))
    conn.execute(text("DELETE FROM sales_persons WHERE id = 5"))
    assert conn.execute(text(rows)).all() == [(1, 7, "Xyz", None), (2, 8, "ABC", None)]

    _load().down(conn)
    assert _column(conn) is None
    assert conn.execute(text("SELECT id, company_id, name FROM buyers ORDER BY id")).all() == [(1, 7, "Xyz"), (2, 8, "ABC")]
