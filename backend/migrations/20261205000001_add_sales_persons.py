"""Sales persons on sales bills (#1456).

- ``company_profiles.enable_sales_persons``: the on/off setting, off for every
  company, so nobody sees a change until they turn it on.
- ``sales_persons``: each company's list of names, with an active flag. One name
  once per company, ignoring case. Never deleted by the app.
- ``invoices.sales_person_id``: who made the sale, NULL on every existing bill.
  Nothing is back-filled: ``created_by`` is who typed the bill, not who sold it.

Additive and safe on existing data: one new table, and two new columns added
with a constant default or empty, so no existing row is rewritten or changed.
Every statement is idempotent; on a fresh database the models have already
built all of it, and this does nothing.

The table is company-scoped, so it is listed in src/db/rls.py. Applying the
policy here rather than leaving it to the next boot means the table never exists
on a shared-hosting database without one. The grants come from ALTER DEFAULT
PRIVILEGES (see 20261030000030), and the boot check refuses to start if they are
missing.
"""

from sqlalchemy import text

from src.core.config import settings
from src.db.rls import ensure_row_level_security


def up(conn) -> None:
    conn.execute(text(
        "ALTER TABLE company_profiles "
        "ADD COLUMN IF NOT EXISTS enable_sales_persons BOOLEAN NOT NULL DEFAULT FALSE"
    ))

    conn.execute(text("""
        CREATE TABLE IF NOT EXISTS sales_persons (
            id SERIAL PRIMARY KEY,
            company_id INTEGER NOT NULL REFERENCES company_profiles(id) ON DELETE CASCADE,
            name VARCHAR(100) NOT NULL,
            is_active BOOLEAN NOT NULL DEFAULT TRUE,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
    """))
    conn.execute(text("CREATE INDEX IF NOT EXISTS ix_sales_persons_id ON sales_persons (id)"))
    conn.execute(text("CREATE INDEX IF NOT EXISTS ix_sales_persons_company_id ON sales_persons (company_id)"))
    conn.execute(text(
        "CREATE UNIQUE INDEX IF NOT EXISTS ux_sales_persons_company_lower_name "
        "ON sales_persons (company_id, lower(name))"
    ))

    conn.execute(text(
        "ALTER TABLE invoices ADD COLUMN IF NOT EXISTS sales_person_id INTEGER "
        "REFERENCES sales_persons(id) ON DELETE SET NULL"
    ))
    conn.execute(text("CREATE INDEX IF NOT EXISTS ix_invoices_sales_person_id ON invoices (sales_person_id)"))

    if settings.is_shared_hosting:
        ensure_row_level_security(conn)


def down(conn) -> None:
    conn.execute(text("DROP INDEX IF EXISTS ix_invoices_sales_person_id"))
    conn.execute(text("ALTER TABLE invoices DROP COLUMN IF EXISTS sales_person_id"))
    conn.execute(text("DROP TABLE IF EXISTS sales_persons"))
    conn.execute(text("ALTER TABLE company_profiles DROP COLUMN IF EXISTS enable_sales_persons"))
