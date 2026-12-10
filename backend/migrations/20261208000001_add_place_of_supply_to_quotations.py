"""Add quotations.place_of_supply (#1583).

A quotation or proforma took its tax heads from the two GSTINs alone, so one for a
customer with no GSTIN in another state was quoted CGST + SGST, and nobody could
pick the state as on a sales bill. The column holds the two-digit state code the
offer is for, as invoices.place_of_supply does.

Only adds a nullable column. Nothing is back-filled and no row is rewritten: NULL
keeps reading an existing quotation the way it was written (tax heads from the
GSTINs), with the totals it was saved with. The table is already company-scoped
and under row-level security (src/db/rls.py), so a new column needs nothing more.
On a fresh database the model has already made it, and this does nothing.
"""

from sqlalchemy import text


def up(conn) -> None:
    conn.execute(text("ALTER TABLE quotations ADD COLUMN IF NOT EXISTS place_of_supply VARCHAR(2)"))


def down(conn) -> None:
    conn.execute(text("ALTER TABLE quotations DROP COLUMN IF EXISTS place_of_supply"))
