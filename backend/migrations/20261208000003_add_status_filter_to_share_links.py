"""Add share_links.status_filter and put it in the one-live-link index (#1551).

A shared Sales by person report is fixed to a period and to a filter (All, Paid or
Unpaid). The filter is stored on the link, so another filter makes another link.
The "one live link per document" index gets the new column so All and Unpaid links
for the same person and dates can both be live.

The index uses ``COALESCE(status_filter, '')``, not the bare column. Every other
link (statements included) has a NULL filter, and Postgres treats NULLs as distinct
in a unique index, so the bare column would let two live links for the same
statement and period through. With the COALESCE every existing row has the same
key as under the old index, so building the new one cannot fail on existing data.

Nothing is back-filled: NULL is "no filter", which every existing link keeps. On a
fresh database the model has already made the column, and the index is rebuilt the
same way.

down() revokes every live sales_report link first. Without that, a person with both
an All and an Unpaid link for the same dates would break the old index, and the
code that down() goes back to cannot open a sales report link anyway.
"""

from sqlalchemy import text


def up(conn) -> None:
    conn.execute(text("ALTER TABLE share_links ADD COLUMN IF NOT EXISTS status_filter VARCHAR(16)"))
    conn.execute(text("DROP INDEX IF EXISTS ux_share_links_live_resource"))
    conn.execute(text("""
        CREATE UNIQUE INDEX IF NOT EXISTS ux_share_links_live_resource
        ON share_links (company_id, resource_type, resource_id, from_date, to_date, (COALESCE(status_filter, '')))
        WHERE revoked_at IS NULL
    """))


def down(conn) -> None:
    conn.execute(text("""
        UPDATE share_links SET revoked_at = NOW()
        WHERE resource_type = 'sales_report' AND revoked_at IS NULL
    """))
    conn.execute(text("DROP INDEX IF EXISTS ux_share_links_live_resource"))
    conn.execute(text("""
        CREATE UNIQUE INDEX IF NOT EXISTS ux_share_links_live_resource
        ON share_links (company_id, resource_type, resource_id, from_date, to_date)
        WHERE revoked_at IS NULL
    """))
    conn.execute(text("ALTER TABLE share_links DROP COLUMN IF EXISTS status_filter"))
