"""Add buyers.last_sales_person_id (#1815).

A new sales bill starts its Sales person box at the person from the customer's
last bill. That person is kept on the customer, so it is the same on every device
and login, and an edited or cancelled bill does not change it.

Only adds one nullable column with its foreign key. Nothing is back-filled and no
row is rewritten: NULL is "none", which every existing customer starts with. The
table is already company-scoped and under row-level security (src/db/rls.py). On a
fresh database the model has already made the column, and this does nothing.
"""

from sqlalchemy import text


def up(conn) -> None:
    conn.execute(text(
        "ALTER TABLE buyers ADD COLUMN IF NOT EXISTS last_sales_person_id INTEGER "
        "REFERENCES sales_persons(id) ON DELETE SET NULL"
    ))


def down(conn) -> None:
    conn.execute(text("ALTER TABLE buyers DROP COLUMN IF EXISTS last_sales_person_id"))
