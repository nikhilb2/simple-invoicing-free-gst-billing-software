"""Add share_links.status_filter and put it in the one-live-link index (#1551).

A shared Sales by person report is fixed to a period and to a filter (All, Paid or
Unpaid). The filter is stored on the link, so another filter makes another link.
The "one live link per document" index gets the new column so All and Unpaid links
for the same person and dates can both be live.

Nothing is back-filled: NULL is "no filter", which every existing link keeps. On a
fresh database the model has already made the column, and the index is rebuilt the
same way.
"""

from sqlalchemy import text


def up(conn) -> None:
    conn.execute(text("ALTER TABLE share_links ADD COLUMN IF NOT EXISTS status_filter VARCHAR(16)"))
    conn.execute(text("DROP INDEX IF EXISTS ux_share_links_live_resource"))
    conn.execute(text("""
        CREATE UNIQUE INDEX IF NOT EXISTS ux_share_links_live_resource
        ON share_links (company_id, resource_type, resource_id, from_date, to_date, status_filter)
        WHERE revoked_at IS NULL
    """))


def down(conn) -> None:
    conn.execute(text("DROP INDEX IF EXISTS ux_share_links_live_resource"))
    conn.execute(text("""
        CREATE UNIQUE INDEX IF NOT EXISTS ux_share_links_live_resource
        ON share_links (company_id, resource_type, resource_id, from_date, to_date)
        WHERE revoked_at IS NULL
    """))
    conn.execute(text("ALTER TABLE share_links DROP COLUMN IF EXISTS status_filter"))
