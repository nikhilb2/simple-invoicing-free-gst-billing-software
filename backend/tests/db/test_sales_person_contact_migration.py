"""The #1551 migration: phone and email added empty, nothing else touched, and removed again by down()."""

import importlib.util
import uuid
from pathlib import Path

import pytest
from sqlalchemy import create_engine, text

from src.core.config import settings

MIGRATION = Path(__file__).resolve().parents[2] / "migrations" / "20261208000002_add_sales_person_contact.py"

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
    schema = f"sp_contact_{uuid.uuid4().hex[:10]}"
    engine = create_engine(settings.DATABASE_URL, connect_args={"options": f"-csearch_path={schema}"})
    with engine.connect() as connection:
        transaction = connection.begin()
        connection.execute(text(f'CREATE SCHEMA "{schema}"'))
        yield connection
        transaction.rollback()
    engine.dispose()


def _column(conn, column: str):
    return conn.execute(text(
        "SELECT data_type, is_nullable, column_default, character_maximum_length FROM information_schema.columns "
        "WHERE table_schema = current_schema() AND table_name = 'sales_persons' AND column_name = :c"
    ), {"c": column}).first()


def test_existing_sales_persons_keep_working_with_no_contacts(conn):
    # sales_persons as #1456 made it, with two people already in it.
    conn.execute(text("""
        CREATE TABLE sales_persons (
            id SERIAL PRIMARY KEY,
            company_id INTEGER NOT NULL,
            name VARCHAR(100) NOT NULL,
            is_active BOOLEAN NOT NULL DEFAULT TRUE,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
    """))
    conn.execute(text("INSERT INTO sales_persons (company_id, name, is_active) VALUES (7, 'Ravi', true), (7, 'Imran', false)"))
    before = conn.execute(text("SELECT id, company_id, name, is_active, updated_at FROM sales_persons ORDER BY id")).all()

    _load().up(conn)
    _load().up(conn)  # Runs twice harmlessly, as on a fresh database built from the models.

    assert _column(conn, "phone") == ("character varying", "YES", None, 20)
    assert _column(conn, "email") == ("character varying", "YES", None, 254)
    # Nothing back-filled, no row rewritten.
    assert conn.execute(text("SELECT id, company_id, name, is_active, updated_at FROM sales_persons ORDER BY id")).all() == before
    assert conn.execute(text("SELECT phone, email FROM sales_persons ORDER BY id")).all() == [(None, None), (None, None)]

    conn.execute(text("UPDATE sales_persons SET phone = '98765 43210', email = 'ravi@example.com' WHERE name = 'Ravi'"))

    _load().down(conn)
    assert _column(conn, "phone") is None
    assert _column(conn, "email") is None
    assert conn.execute(text("SELECT id, name, is_active FROM sales_persons ORDER BY id")).all() == [
        (row.id, row.name, row.is_active) for row in before
    ]
