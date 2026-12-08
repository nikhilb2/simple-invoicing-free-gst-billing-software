"""Add sales_persons.phone and sales_persons.email (#1551).

A sales person was only a name. The Sales by person report is going to be sent to
the person on WhatsApp or by email, so each one gets an optional phone number and
email address, filled in under Settings › Sales persons.

Only adds two nullable columns. Nothing is back-filled and no row is rewritten:
NULL is "none", which every existing sales person keeps. The table is already
company-scoped and under row-level security (src/db/rls.py), so new columns need
nothing more. On a fresh database the model has already made them, and this does
nothing.
"""

from sqlalchemy import text


def up(conn) -> None:
    conn.execute(text("ALTER TABLE sales_persons ADD COLUMN IF NOT EXISTS phone VARCHAR(20)"))
    conn.execute(text("ALTER TABLE sales_persons ADD COLUMN IF NOT EXISTS email VARCHAR(254)"))


def down(conn) -> None:
    conn.execute(text("ALTER TABLE sales_persons DROP COLUMN IF EXISTS email"))
    conn.execute(text("ALTER TABLE sales_persons DROP COLUMN IF EXISTS phone"))
