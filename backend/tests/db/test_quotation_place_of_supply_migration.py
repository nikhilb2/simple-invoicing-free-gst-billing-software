"""The #1583 migration only adds a nullable quotations.place_of_supply: no row changes."""

import importlib.util
import uuid
from pathlib import Path

import pytest
from sqlalchemy import create_engine, text

from src.core.config import settings

MIGRATION = Path(__file__).resolve().parents[2] / "migrations" / "20261208000001_add_place_of_supply_to_quotations.py"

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
    schema = f"quote_pos_{uuid.uuid4().hex[:10]}"
    engine = create_engine(settings.DATABASE_URL, connect_args={"options": f"-csearch_path={schema}"})
    with engine.connect() as connection:
        transaction = connection.begin()
        connection.execute(text(f'CREATE SCHEMA "{schema}"'))
        # Only the columns this test reads.
        connection.execute(text(
            "CREATE TABLE quotations (id INTEGER PRIMARY KEY, cgst_amount NUMERIC(10, 2), igst_amount NUMERIC(10, 2))"
        ))
        connection.execute(text("INSERT INTO quotations VALUES (1, 90, 0), (2, 0, 180)"))
        yield connection
        transaction.rollback()
    engine.dispose()


def _rows(conn) -> list[tuple]:
    return [tuple(row) for row in conn.execute(text(
        "SELECT id, cgst_amount, igst_amount, place_of_supply FROM quotations ORDER BY id"
    ))]


def _column(conn):
    return conn.execute(text(
        "SELECT data_type, is_nullable, character_maximum_length, column_default FROM information_schema.columns "
        "WHERE table_schema = current_schema() AND table_name = 'quotations' AND column_name = 'place_of_supply'"
    )).first()


def test_up_adds_an_empty_nullable_column_and_changes_no_row(conn):
    migration = _load()
    migration.up(conn)
    assert tuple(_column(conn)) == ("character varying", "YES", 2, None)
    assert _rows(conn) == [(1, 90, 0, None), (2, 0, 180, None)]

    # Twice is harmless and keeps a value already saved.
    conn.execute(text("UPDATE quotations SET place_of_supply = '29' WHERE id = 2"))
    migration.up(conn)
    assert _rows(conn)[1][3] == "29"

    # The previous image inserts without the column.
    conn.execute(text("INSERT INTO quotations (id, cgst_amount, igst_amount) VALUES (3, 9, 0)"))
    assert _rows(conn)[2][3] is None


def test_down_drops_it_and_up_runs_again(conn):
    migration = _load()
    migration.up(conn)
    migration.down(conn)
    assert _column(conn) is None
    migration.down(conn)
    migration.up(conn)
    assert _column(conn) is not None
