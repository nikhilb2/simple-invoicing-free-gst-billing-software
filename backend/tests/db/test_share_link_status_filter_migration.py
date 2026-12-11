"""The #1551 share link migration: status_filter added empty, the one-live-link index
still holds for statements, and down() works after a person has two report links."""

import importlib.util
import uuid
from pathlib import Path

import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.exc import IntegrityError

from src.core.config import settings

MIGRATION = Path(__file__).resolve().parents[2] / "migrations" / "20261208000003_add_status_filter_to_share_links.py"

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
    schema = f"share_status_{uuid.uuid4().hex[:10]}"
    engine = create_engine(settings.DATABASE_URL, connect_args={"options": f"-csearch_path={schema}"})
    with engine.connect() as connection:
        transaction = connection.begin()
        connection.execute(text(f'CREATE SCHEMA "{schema}"'))
        # share_links as 20260903000001 made it (no foreign keys: only this table matters here).
        connection.execute(text("""
            CREATE TABLE share_links (
                id SERIAL PRIMARY KEY,
                company_id INTEGER NOT NULL,
                token VARCHAR(64) NOT NULL UNIQUE,
                resource_type VARCHAR(32) NOT NULL,
                resource_id INTEGER NOT NULL,
                from_date DATE,
                to_date DATE,
                revoked_at TIMESTAMP,
                view_count INTEGER NOT NULL DEFAULT 0,
                last_viewed_at TIMESTAMP,
                created_by_user_id INTEGER,
                created_at TIMESTAMP NOT NULL DEFAULT NOW()
            )
        """))
        connection.execute(text("""
            CREATE UNIQUE INDEX ux_share_links_live_resource
            ON share_links (company_id, resource_type, resource_id, from_date, to_date)
            WHERE revoked_at IS NULL
        """))
        yield connection
        transaction.rollback()
    engine.dispose()


def _insert(conn, token, resource_type="ledger_statement", resource_id=5, status=None, revoked=False):
    columns = "company_id, token, resource_type, resource_id, from_date, to_date, revoked_at"
    values = ":company, :token, :type, :id, DATE '2026-12-01', DATE '2026-12-07', :revoked"
    params = {
        "company": 7, "token": token, "type": resource_type, "id": resource_id,
        "revoked": "2026-12-08 10:00" if revoked else None,
    }
    if status is not None:
        columns += ", status_filter"
        values += ", :status"
        params["status"] = status
    conn.execute(text(f"INSERT INTO share_links ({columns}) VALUES ({values})"), params)


def _refused(conn, **kwargs) -> bool:
    savepoint = conn.begin_nested()
    try:
        _insert(conn, **kwargs)
    except IntegrityError:
        savepoint.rollback()
        return True
    savepoint.rollback()
    return False


def _column(conn):
    return conn.execute(text(
        "SELECT data_type, is_nullable, character_maximum_length FROM information_schema.columns "
        "WHERE table_schema = current_schema() AND table_name = 'share_links' AND column_name = 'status_filter'"
    )).first()


def test_up_keeps_existing_links_and_one_live_link_per_statement(conn):
    _insert(conn, "statement-live")
    _insert(conn, "statement-old", revoked=True)
    before = conn.execute(text("SELECT id, token, revoked_at FROM share_links ORDER BY id")).all()

    _load().up(conn)
    _load().up(conn)  # Runs twice harmlessly, as on a fresh database built from the models.

    assert _column(conn) == ("character varying", "YES", 16)
    assert conn.execute(text("SELECT id, token, revoked_at FROM share_links ORDER BY id")).all() == before
    assert conn.execute(text("SELECT status_filter FROM share_links")).scalars().all() == [None, None]

    # A statement link has no filter (NULL), and still only one may be live.
    assert _refused(conn, token="statement-second")
    # A report: one live link per filter, so All and Unpaid live side by side.
    _insert(conn, "report-all", "sales_report", 9, "all")
    _insert(conn, "report-unpaid", "sales_report", 9, "unpaid")
    assert _refused(conn, token="report-unpaid-again", resource_type="sales_report", resource_id=9, status="unpaid")


def test_down_revokes_report_links_so_the_old_index_can_be_rebuilt(conn):
    _insert(conn, "statement-live")
    _load().up(conn)
    _insert(conn, "report-all", "sales_report", 9, "all")
    _insert(conn, "report-unpaid", "sales_report", 9, "unpaid")

    _load().down(conn)

    assert _column(conn) is None
    rows = conn.execute(text("SELECT token, revoked_at IS NOT NULL FROM share_links ORDER BY id")).all()
    # The statement link is untouched; both report links are revoked, not deleted.
    assert rows == [("statement-live", False), ("report-all", True), ("report-unpaid", True)]
    index = conn.execute(text(
        "SELECT indexdef FROM pg_indexes WHERE schemaname = current_schema() AND indexname = 'ux_share_links_live_resource'"
    )).scalar_one()
    assert "status_filter" not in index and "WHERE (revoked_at IS NULL)" in index
    assert _refused(conn, token="statement-second")
