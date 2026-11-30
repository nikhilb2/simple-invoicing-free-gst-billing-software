"""Repeat a sales bill every month (#1225).

Adds three nullable columns to ``invoices`` and an index for the "Bills due to
repeat" list:

- ``repeat_day`` SMALLINT: 1-28, or 31 for the month's last day.
- ``repeat_until`` DATE: the optional stop date.
- ``repeat_next_date`` DATE: when the next bill is due. NULL means not repeating.

Safe on existing data: the columns are added empty, so every invoice saved before
this release simply does not repeat, and nothing is rewritten. On a fresh database
the table already has the columns and index from the model, so the IF NOT EXISTS
statements do nothing.
"""

from sqlalchemy import text


def up(conn) -> None:
    conn.execute(text("ALTER TABLE invoices ADD COLUMN IF NOT EXISTS repeat_day SMALLINT"))
    conn.execute(text("ALTER TABLE invoices ADD COLUMN IF NOT EXISTS repeat_until DATE"))
    conn.execute(text("ALTER TABLE invoices ADD COLUMN IF NOT EXISTS repeat_next_date DATE"))
    conn.execute(text(
        "CREATE INDEX IF NOT EXISTS ix_invoices_company_repeat_next_date "
        "ON invoices (company_id, repeat_next_date)"
    ))


def down(conn) -> None:
    conn.execute(text("DROP INDEX IF EXISTS ix_invoices_company_repeat_next_date"))
    conn.execute(text("ALTER TABLE invoices DROP COLUMN IF EXISTS repeat_next_date"))
    conn.execute(text("ALTER TABLE invoices DROP COLUMN IF EXISTS repeat_until"))
    conn.execute(text("ALTER TABLE invoices DROP COLUMN IF EXISTS repeat_day"))
