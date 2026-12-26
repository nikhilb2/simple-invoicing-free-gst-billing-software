"""Remember a CMP-08 quarter's turnover and tax at the moment it is marked filed.

``composition_return_filings.filed_value`` and ``filed_tax`` let the statement say
when bills added, edited or cancelled later no longer match what was filed (#1859).

Additive and safe on existing data: two nullable columns, no backfill. A quarter
marked filed before this has NULL, because what it was filed with is not known, and
it gets no "changed after filing" warning. Idempotent.

``rate`` is part of the table since 20261218000001. A database that ran an earlier
draft of that migration (while #1825 was open) has the table without it, and CMP-08
answers 500 there. Adding it here repairs those; everywhere else it does nothing.
"""

from sqlalchemy import text


def up(conn) -> None:
    conn.execute(text("ALTER TABLE composition_return_filings ADD COLUMN IF NOT EXISTS rate NUMERIC(5, 2)"))
    conn.execute(text("ALTER TABLE composition_return_filings ADD COLUMN IF NOT EXISTS filed_value NUMERIC(14, 2)"))
    conn.execute(text("ALTER TABLE composition_return_filings ADD COLUMN IF NOT EXISTS filed_tax NUMERIC(14, 2)"))


def down(conn) -> None:
    conn.execute(text("ALTER TABLE composition_return_filings DROP COLUMN IF EXISTS filed_tax"))
    conn.execute(text("ALTER TABLE composition_return_filings DROP COLUMN IF EXISTS filed_value"))
