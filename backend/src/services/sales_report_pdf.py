"""Reports › Sales by person as a PDF (#1551): the screen's rows and totals, in the statement's style.

The rows and totals come from ``summary_rows`` and ``person_bill_rows``, the same
code the page and the CSV read, so the three agree. It looks like the ledger
statement (same CSS, header, grey box and figure cards) and always prints on A4
(A5 when that is the company's default; never a thermal roll, as for any report).

One difference from the CSV: ``Credit notes`` and ``TDS`` are left off the PDF when
every row of the whole report is 0 in that column. The CSV always keeps them.
"""

import re
from datetime import date, datetime, timezone
from html import escape

from src.models.company import CompanyProfile
from src.services.pdf_paper import ReportPaper, page_css
from src.services.gst_tax_service import IST
from src.services.pdf_templates.builders import _fmt_currency
from src.services.pdf_templates.ledger_template import _A5_REPORT_CSS
from src.services.sales_report_csv import STATUS_WORDS, ordered_summary_rows, summary_name

ALL_PERSONS = "All sales persons"

_SHOWING = {
    "all": ("All bills", "Every bill, paid or not."),
    "paid": ("Paid bills only", "Bills with nothing still due."),
    "unpaid": ("Unpaid bills only", "Bills with money still due, including part-paid ones."),
}
_SUMMARY_NOTE = "One row for each active sales person, and the bills with no sales person."

_CSS = """
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body {
    font-family: -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, 'Noto Sans', 'Noto Sans Devanagari', sans-serif;
    font-size: 10px; color: #1f2937; line-height: 1.5;
  }
  .eyebrow { font-size: 8px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.08em; color: #6b7280; margin-bottom: 2px; }
  .sheet { width: 100%; }
  .sheet__header { display: flex; justify-content: space-between; align-items: flex-start; padding-bottom: 16px; border-bottom: 2px solid #e5e7eb; margin-bottom: 16px; }
  .sheet__header h3 { font-size: 16px; font-weight: 700; margin-bottom: 4px; }
  .sheet__header p { font-size: 9px; color: #6b7280; margin-bottom: 1px; }
  .sheet__meta { text-align: right; max-width: 55%; }
  .sheet__meta h2 { font-size: 14px; font-weight: 700; margin-bottom: 2px; }
  .sheet__meta p { font-size: 9px; color: #6b7280; }
  .badge { display: inline-block; padding: 3px 10px; border-radius: 4px; font-size: 9px; font-weight: 600; color: #1a56db; background: #eff6ff; margin-bottom: 6px; }
  .ledger-info { display: flex; justify-content: space-between; gap: 12px; background: #f9fafb; border: 1px solid #e5e7eb; border-radius: 6px; padding: 12px 14px; margin-bottom: 16px; }
  .ledger-info h4 { font-size: 12px; font-weight: 600; margin-bottom: 2px; }
  .ledger-info p { font-size: 9px; color: #4b5563; margin-bottom: 1px; }
  .ledger-info .muted-line { color: #6b7280; }
  .ledger-info__made { text-align: right; white-space: nowrap; }
  .summary { display: flex; justify-content: space-between; gap: 12px; margin-bottom: 16px; }
  .summary-item { flex: 1; background: #f9fafb; border: 1px solid #e5e7eb; border-radius: 6px; padding: 10px 12px; text-align: center; }
  .summary-item .label { font-size: 8px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.06em; color: #6b7280; margin-bottom: 2px; }
  .summary-item .value { font-size: 13px; font-weight: 700; color: #1f2937; }
  .summary-item.highlight .value { color: #1a56db; font-size: 15px; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 8px; font-size: 9px; }
  thead { display: table-header-group; }
  tr { break-inside: avoid; }
  thead th { background: #f3f4f6; color: #374151; font-weight: 600; font-size: 8px; text-transform: uppercase; letter-spacing: 0.04em; padding: 7px 8px; border-bottom: 2px solid #d1d5db; text-align: left; white-space: nowrap; }
  thead th.right { text-align: right; }
  tbody td { padding: 6px 8px; border-bottom: 1px solid #e5e7eb; vertical-align: top; }
  tbody td.right { text-align: right; }
  td.nowrap { white-space: nowrap; }
  tbody tr.total td { background: #f3f4f6; font-weight: 700; border-top: 2px solid #d1d5db; border-bottom: 2px solid #d1d5db; }
  tbody td.empty { text-align: center; color: #9ca3af; }
  .strong { font-weight: 700; }
  .italic { font-style: italic; color: #6b7280; }
  table.dense thead th, table.dense tbody td { padding-left: 5px; padding-right: 5px; }
  .muted { font-size: 8px; color: #9ca3af; }
  .footer { margin-top: 8px; text-align: right; }
"""


# On A5 nine columns need less room: the table's text steps down a size, as on the Day Book.
_A5_TABLE_CSS = """
  thead th, tbody td { padding-left: 3px; padding-right: 3px; font-size: 7.5px; }
  thead th { font-size: 7px; letter-spacing: 0; }
"""


def _e(text: str | None) -> str:
    return escape(text or "")


def _day(value: date | datetime | None) -> str:
    return value.strftime("%d %b %Y") if value else "N/A"


def period_text(date_from: date | None, date_to: date | None) -> str:
    if date_from and date_to:
        return f"{_day(date_from)} &ndash; {_day(date_to)}"
    if date_from:
        return f"From {_day(date_from)}"
    if date_to:
        return f"Up to {_day(date_to)}"
    return "All dates"


def _css_string(text: str) -> str:
    """Text safe inside a CSS ``content: "…"`` string that sits in a ``<style>`` block.

    ``<`` and ``>`` are escaped too: HTML ends the block at the first ``</style>``, whatever CSS thinks.
    """
    return re.sub(r'[\\"\n\r<>]', lambda m: "\\" + format(ord(m.group()), "x") + " ", text)


def _now_utc() -> datetime:
    return datetime.now(timezone.utc)


# Each column: key, heading, right-aligned, never wraps.
_BILL_COLUMNS = [
    ("number", "Bill number", False, True),
    ("date", "Date", False, True),
    ("customer", "Customer", False, False),
    ("amount", "Amount", True, True),
    ("credit_notes", "Credit notes", True, True),
    ("received", "Received", True, True),
    ("tds", "TDS", True, True),
    ("balance", "Still due", True, True),
    ("status", "Status", False, True),
]
_SUMMARY_COLUMNS = [
    ("name", "Sales person", False, False),
    ("bills", "Bills", True, True),
    ("billed", "Billed", True, True),
    ("credit_notes", "Credit notes", True, True),
    ("received", "Received", True, True),
    ("tds", "TDS", True, True),
    ("balance", "Still due", True, True),
]
_OPTIONAL = ("credit_notes", "tds")


def _hidden(rows: list[dict], totals: dict) -> list[str]:
    """Credit notes / TDS columns that are 0 in every row of the whole report."""
    return [
        column for column in _OPTIONAL
        if not float(totals.get(column) or 0) and not any(float(row.get(column) or 0) for row in rows)
    ]


def _note(hidden: list[str]) -> str:
    if not hidden:
        return ""
    what = "credit notes or TDS" if len(hidden) == 2 else ("credit notes" if hidden == ["credit_notes"] else "TDS")
    return f'<p class="muted">No {what} on these bills.</p>'


def _table(columns, cells: list[dict], total_cells: dict, hidden: list[str], label_span: int) -> str:
    shown = [column for column in columns if column[0] not in hidden]
    head = "".join(f'<th class="{"right" if right else ""}">{title}</th>' for _, title, right, _ in shown)
    body = ""
    for row in cells:
        classes = row.get("_class", "")
        body += "<tr>" + "".join(
            f'<td class="{"right " if right else ""}{"nowrap " if nowrap else ""}{classes}">{row[key]}</td>'
            for key, _, right, nowrap in shown
        ) + "</tr>"
    if not cells:
        body = f'<tr><td class="empty" colspan="{len(shown)}">No bills in this period</td></tr>'
    else:
        keys = [key for key, *_ in shown]
        body += f'<tr class="total"><td colspan="{label_span}">{total_cells["label"]}</td>' + "".join(
            f'<td class="right">{total_cells.get(key, "")}</td>' for key in keys[label_span:]
        ) + "</tr>"
    dense = " dense" if len(shown) == len(columns) and len(columns) == 9 else ""
    return f'<table class="{dense.strip()}"><thead><tr>{head}</tr></thead><tbody>{body}</tbody></table>'


def _money(value, currency: str) -> str:
    return _fmt_currency(float(value or 0), currency)


def _blank_zero(value, currency: str) -> str:
    return _money(value, currency) if float(value or 0) else ""


def _bill_cells(items: list[dict], currency: str) -> list[dict]:
    cells = []
    for item in items:
        status = STATUS_WORDS.get(item["payment_status"], item["payment_status"])
        cells.append({
            "number": _e(item["invoice_number"] or f"#{item['invoice_id']}"),
            "date": _day(item["invoice_date"]),
            "customer": _e(item["ledger_name"]),
            "amount": _money(item["total_amount"], currency),
            "credit_notes": _blank_zero(item["credit_notes"], currency),
            "received": _blank_zero(item["received"], currency),
            "tds": _blank_zero(item["tds"], currency),
            "balance": _money(item["balance"], currency),
            "status": f'<span class="strong">{status}</span>' if item["payment_status"] == "unpaid" else status,
        })
    return cells


def _summary_cells(rows: list[dict], currency: str) -> list[dict]:
    cells = []
    for row in ordered_summary_rows(rows):
        name = _e(summary_name(row))
        cells.append({
            "name": name,
            "bills": str(row["bills"]),
            "billed": _money(row["billed"], currency),
            "credit_notes": _money(row["credit_notes"], currency),
            "received": _money(row["received"], currency),
            "tds": _money(row["tds"], currency),
            "balance": _money(row["balance"], currency),
            "_class": "italic" if row["sales_person_id"] is None else "",
        })
    return cells


def build_sales_report_html(
    company: CompanyProfile | None,
    *,
    who: str | None,
    date_from: date | None,
    date_to: date | None,
    status: str,
    totals: dict,
    items: list[dict] | None = None,
    summary: list[dict] | None = None,
    made_on: datetime | None = None,
    paper: ReportPaper = "a4",
    currency: str = "INR",
) -> str:
    """``who`` is the person's name, ``NO_SALES_PERSON``, or ``None`` for the all-persons summary."""
    # India's date and time, the way every other document of the app is dated; a naive ``made_on`` is UTC.
    made_on = made_on or _now_utc()
    if made_on.tzinfo is None:
        made_on = made_on.replace(tzinfo=timezone.utc)
    made_on = made_on.astimezone(IST)
    headline, meaning = _SHOWING[status]
    if who is None:
        title = ALL_PERSONS
        meaning = _SUMMARY_NOTE
        rows = summary or []
        hidden = _hidden(rows, totals)
        total_cells = {
            "label": "Total", "bills": str(totals["bills"]), "billed": _money(totals["billed"], currency),
            "credit_notes": _money(totals["credit_notes"], currency), "received": _money(totals["received"], currency),
            "tds": _money(totals["tds"], currency), "balance": _money(totals["balance"], currency),
        }
        table = _table(_SUMMARY_COLUMNS, _summary_cells(rows, currency), total_cells, hidden, 1)
    else:
        title = who
        rows = items or []
        hidden = _hidden(rows, totals)
        bills = totals["bills"]
        total_cells = {
            "label": f"Total &middot; {bills} bill{'' if bills == 1 else 's'}", "amount": _money(totals["billed"], currency),
            "credit_notes": _money(totals["credit_notes"], currency), "received": _money(totals["received"], currency),
            "tds": _money(totals["tds"], currency), "balance": _money(totals["balance"], currency),
        }
        table = _table(_BILL_COLUMNS, _bill_cells(rows, currency), total_cells, hidden, 3)

    company_name = _e(company.name) if company else "Company"
    company_address = _e(company.address) if company else ""
    company_gst = f"GSTIN: {_e(company.gst)}" if company and company.gst else ""
    company_phone = f"Phone: {_e(company.phone_number)}" if company and company.phone_number else ""
    company_details = " &middot; ".join(p for p in [company_gst, company_phone] if p)
    company_email = f"Email: {_e(company.email)}" if company and company.email else ""
    company_website = f"Web: {_e(company.website)}" if company and company.website else ""
    company_contact = " &middot; ".join(p for p in [company_email, company_website] if p)
    a5 = f"<style>{_A5_REPORT_CSS}{_A5_TABLE_CSS}</style>" if paper == "a5" else ""
    footer_text = _css_string(f"Sales report: {title} · Page ")
    note = _note(hidden) if rows else ""

    return f"""<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<title>{_e(f"Sales report: {title}")}</title>
<style>
  {page_css(paper)}
  @page {{ @bottom-right {{ content: "{footer_text}" counter(page) " of " counter(pages); font-family: 'Noto Sans', 'Noto Sans Devanagari', sans-serif; font-size: 8px; color: #9ca3af; }} }}
{_CSS}
</style>
{a5}
</head>
<body>
<div class="sheet">
  <header class="sheet__header">
    <div>
      <p class="eyebrow">Issued by</p>
      <h3>{company_name}</h3>
      <p>{company_address}</p>
      <p>{company_details}</p>
      <p>{company_contact}</p>
    </div>
    <div class="sheet__meta">
      <span class="badge">Sales report</span>
      <h2>{_e(title)}</h2>
      <p>{period_text(date_from, date_to)}</p>
    </div>
  </header>

  <section class="ledger-info">
    <div>
      <p class="eyebrow">Showing</p>
      <h4>{headline}</h4>
      <p class="muted-line">{meaning}</p>
    </div>
    <div class="ledger-info__made">
      <p class="eyebrow">Made on</p>
      <h4>{_day(made_on)}</h4>
    </div>
  </section>

  <section class="summary">
    <div class="summary-item">
      <p class="label">Billed</p>
      <p class="value">{_money(totals["billed"], currency)}</p>
    </div>
    <div class="summary-item">
      <p class="label">Received</p>
      <p class="value">{_money(totals["received"], currency)}</p>
    </div>
    <div class="summary-item highlight">
      <p class="label">Still due</p>
      <p class="value">{_money(totals["balance"], currency)}</p>
    </div>
  </section>

  <section>
    {table}
    {note}
  </section>

  <section class="footer">
    <p class="muted">Generated on {made_on.strftime('%d %b %Y %H:%M')} IST</p>
  </section>
</div>
</body>
</html>"""


def pdf_filename(who: str | None, date_from: date | None, date_to: date | None, status: str) -> str:
    """``sales-report-ravi-kumar-2026-11-01-to-2026-12-07.pdf`` (``-unpaid`` / ``-paid`` after a chip).

    ASCII only, because it goes in a header; a name with no Latin letters falls back to ``sales-person``.
    """
    slug = "all-sales-persons" if who is None else (re.sub(r"[^a-z0-9]+", "-", who.lower()).strip("-") or "sales-person")
    suffix = "" if status == "all" else f"-{status}"
    return f"sales-report-{slug}-{date_from or 'start'}-to-{date_to or 'today'}{suffix}.pdf"
