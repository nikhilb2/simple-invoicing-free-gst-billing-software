import api from '../../api/client';
import { salesPersonEmailError } from './salesPersons';
import { buildRangePresets, toIsoDate, type DateRange, type RangePreset } from '../../utils/dateRanges';

/**
 * Reports › Sales by person (#1484): the calls, the URL filters and the words
 * of the page, kept here so they can be tested without rendering.
 *
 * The API is #1457 (summary and a person's bills) plus `/sales-persons/none/invoices`
 * (#1484) for the bills with no sales person. Payments are never stored here:
 * "Payment received" opens the normal payment sheet.
 */

/** A name in the company's list (#1456). Removed ones are inactive, never deleted. */
export type ReportSalesPerson = { id: number; name: string; is_active: boolean; phone?: string | null; email?: string | null };

/** The company setting (#1456) the sidebar and this page read. */
export type SalesPersonsSetting = { enable_sales_persons?: boolean };

export type SalesTotals = {
  bills: number;
  billed: number;
  credit_notes: number;
  received: number;
  tds: number;
  balance: number;
};

/** One row of the summary. `sales_person_id` null: the bills with no sales person. */
export type SalesSummaryRow = SalesTotals & {
  sales_person_id: number | null;
  name: string | null;
  is_active: boolean | null;
};

export type SalesSummary = { rows: SalesSummaryRow[]; totals: SalesTotals };

export type PersonBill = {
  invoice_id: number;
  invoice_number: string | null;
  invoice_date: string;
  ledger_id: number | null;
  ledger_name: string | null;
  total_amount: number;
  credit_notes: number;
  received: number;
  tds: number;
  balance: number;
  payment_status: string;
};

export type PersonBills = {
  sales_person_id: number | null;
  name: string | null;
  is_active: boolean | null;
  items: PersonBill[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
  /** Over every bill in the range, not only this page. */
  totals: SalesTotals;
};

/** `all`, `none` (bills with no sales person) or a sales person's id. */
export type PersonFilter = 'all' | 'none' | number;

/**
 * The `All` `Paid` `Unpaid` chips (#1551). The server decides with the bill list's
 * own payment status: Unpaid is every bill with money still due, part paid included.
 */
export type BillStatusFilter = 'all' | 'paid' | 'unpaid';

export const BILL_STATUS_OPTIONS: { value: BillStatusFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'paid', label: 'Paid' },
  { value: 'unpaid', label: 'Unpaid' },
];

export const salesReportQueryKeys = {
  /** The same key as the Settings page's full list (#1483), so a change there shows here. */
  persons: ['sales-persons', 'all'] as const,
  summary: (range: DateRange, status: BillStatusFilter) =>
    ['sales-persons', 'summary', range.fromDate, range.toDate, status] as const,
  bills: (person: 'none' | number, range: DateRange, status: BillStatusFilter, page: number) =>
    ['sales-persons', 'invoices', person, range.fromDate, range.toDate, status, page] as const,
};

export const BILLS_PAGE_SIZE = 50;

export async function fetchReportSalesPersons(): Promise<ReportSalesPerson[]> {
  const res = await api.get<ReportSalesPerson[]>('/sales-persons/', { params: { include_inactive: true } });
  return res.data;
}

export async function fetchSalesSummary(range: DateRange, status: BillStatusFilter): Promise<SalesSummary> {
  const res = await api.get<SalesSummary>('/sales-persons/summary', {
    params: { date_from: range.fromDate, date_to: range.toDate, status },
  });
  return res.data;
}

export async function fetchPersonBills(
  person: 'none' | number,
  range: DateRange,
  status: BillStatusFilter,
  page: number,
): Promise<PersonBills> {
  const res = await api.get<PersonBills>(`/sales-persons/${person}/invoices`, {
    params: { date_from: range.fromDate, date_to: range.toDate, status, page, page_size: BILLS_PAGE_SIZE },
  });
  return res.data;
}

// ── Export CSV and PDF (#1551) ───────────────────────────────────────────────

export type ExportFormat = 'pdf' | 'csv';

/** What is on screen: the all-persons summary, or one person's bills (also No sales person). */
export function salesReportExportPath(person: PersonFilter, format: ExportFormat): string {
  const kind = format === 'pdf' ? 'pdf' : 'export';
  return person === 'all' ? `/sales-persons/summary/${kind}` : `/sales-persons/${person}/invoices/${kind}`;
}

export const salesReportCsvPath = (person: PersonFilter) => salesReportExportPath(person, 'csv');
export const salesReportPdfPath = (person: PersonFilter) => salesReportExportPath(person, 'pdf');

/** The server's file name from `Content-Disposition`, or the fallback. */
export function filenameFromDisposition(disposition: string | null | undefined, fallback: string): string {
  return /filename="?([^";]+)"?/i.exec(disposition ?? '')?.[1] ?? fallback;
}

/** On the one-person view an empty list has nothing to export; the summary always has rows. */
export function exportsDisabled(person: PersonFilter, bills: PersonBills | undefined): boolean {
  return person !== 'all' && (bills?.total ?? 0) === 0;
}

export const CSV_DOWNLOAD_ERROR = 'Couldn’t download the CSV. Try again.';
export const PDF_DOWNLOAD_ERROR = 'Couldn’t download the PDF. Try again.';

/** Every page, the same dates, chip and order as the screen, made by the server. */
async function downloadSalesReport(
  person: PersonFilter,
  range: DateRange,
  status: BillStatusFilter,
  format: ExportFormat,
): Promise<void> {
  const response = await api.get(salesReportExportPath(person, format), {
    params: { date_from: range.fromDate, date_to: range.toDate, status },
    responseType: 'blob',
  });
  const filename = filenameFromDisposition(
    String(response.headers?.['content-disposition'] ?? ''),
    `sales_by_person_${range.fromDate}_${range.toDate}.${format}`,
  );
  const url = window.URL.createObjectURL(response.data as Blob);
  try {
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
  } finally {
    window.URL.revokeObjectURL(url);
  }
}

export const downloadSalesReportCsv = (person: PersonFilter, range: DateRange, status: BillStatusFilter) =>
  downloadSalesReport(person, range, status, 'csv');

export const downloadSalesReportPdf = (person: PersonFilter, range: DateRange, status: BillStatusFilter) =>
  downloadSalesReport(person, range, status, 'pdf');

// ── Dates ────────────────────────────────────────────────────────────────────

const PRESET_KEYS = ['month', 'last-month', 'quarter', 'fy'] as const;

/** The April–March financial year that holds `today`, for a company with none set up. */
export function financialYearOf(today: Date = new Date()): { start_date: string; end_date: string } {
  const startYear = today.getMonth() >= 3 ? today.getFullYear() : today.getFullYear() - 1;
  return { start_date: `${startYear}-04-01`, end_date: `${startYear + 1}-03-31` };
}

/** `This month`, `Last month`, `This quarter`, `Financial year`, in that order. */
export function salesReportPresets(fy?: { start_date: string; end_date: string } | null): RangePreset[] {
  const all = buildRangePresets(fy?.start_date && fy?.end_date ? fy : financialYearOf());
  return PRESET_KEYS.map((key) => all.find((preset) => preset.key === key)).filter(
    (preset): preset is RangePreset => preset !== undefined,
  );
}

/** This month: the page's default range. */
export function defaultSalesRange(today: Date = new Date()): DateRange {
  return { fromDate: toIsoDate(new Date(today.getFullYear(), today.getMonth(), 1)), toDate: toIsoDate(today) };
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function dayMonth(iso: string): string {
  const [, month, day] = iso.split('-').map(Number);
  return `${day} ${MONTHS[month - 1]}`;
}

/** `1 Apr 2026 – 31 Mar 2027`: the eyebrow over the table. */
export function rangeLabel(range: DateRange): string {
  return `${dayMonth(range.fromDate)} ${range.fromDate.slice(0, 4)} – ${dayMonth(range.toDate)} ${range.toDate.slice(0, 4)}`;
}

/** `1 Dec 2026 and 7 Dec 2026`: always with the years (Naina's empty message under a chip, #1551). */
export function fullBetweenLabel(range: DateRange): string {
  return `${dayMonth(range.fromDate)} ${range.fromDate.slice(0, 4)} and ${dayMonth(range.toDate)} ${range.toDate.slice(0, 4)}`;
}

/** `1 Nov and 30 Nov`, with the years only when they differ. */
export function betweenLabel(range: DateRange): string {
  const sameYear = range.fromDate.slice(0, 4) === range.toDate.slice(0, 4);
  if (sameYear) return `${dayMonth(range.fromDate)} and ${dayMonth(range.toDate)}`;
  return `${dayMonth(range.fromDate)} ${range.fromDate.slice(0, 4)} and ${dayMonth(range.toDate)} ${range.toDate.slice(0, 4)}`;
}

// ── URL filters ──────────────────────────────────────────────────────────────

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * `?person=12&from=…&to=…&status=unpaid`. Anything missing or malformed falls back
 * to All sales persons, this month and All bills.
 */
export function parseSalesReportFilters(params: URLSearchParams, fallback: DateRange = defaultSalesRange()): {
  person: PersonFilter;
  range: DateRange;
  status: BillStatusFilter;
} {
  const raw = params.get('person');
  let person: PersonFilter = 'all';
  if (raw === 'none') person = 'none';
  else if (raw && /^\d+$/.test(raw)) person = Number(raw);

  const from = params.get('from');
  const to = params.get('to');
  const rawStatus = params.get('status');
  return {
    person,
    range: {
      fromDate: from && ISO_DATE.test(from) ? from : fallback.fromDate,
      toDate: to && ISO_DATE.test(to) ? to : fallback.toDate,
    },
    status: rawStatus === 'paid' || rawStatus === 'unpaid' ? rawStatus : 'all',
  };
}

/** The same shape back; person and status are left out when they are All. */
export function buildSalesReportParams(person: PersonFilter, range: DateRange, status: BillStatusFilter = 'all'): URLSearchParams {
  const params = new URLSearchParams();
  if (person !== 'all') params.set('person', String(person));
  params.set('from', range.fromDate);
  params.set('to', range.toDate);
  if (status !== 'all') params.set('status', status);
  return params;
}

// ── Words ────────────────────────────────────────────────────────────────────

export const NO_SALES_PERSON = 'No sales person';

/**
 * The `Sales person` select: `All sales persons`, the active names, removed ones
 * as `Imran (removed)`, then `No sales person`. The server sends them A–Z.
 */
export function salesPersonFilterOptions(persons: ReportSalesPerson[]): { value: string; label: string }[] {
  return [
    { value: 'all', label: 'All sales persons' },
    ...persons.filter((person) => person.is_active).map((person) => ({ value: String(person.id), label: person.name })),
    ...persons.filter((person) => !person.is_active).map((person) => ({ value: String(person.id), label: `${person.name} (removed)` })),
    { value: 'none', label: NO_SALES_PERSON },
  ];
}

/** The All table's order: active persons, then removed ones, then the no-sales-person row. */
export function orderSummaryRows(rows: SalesSummaryRow[]): SalesSummaryRow[] {
  const rank = (row: SalesSummaryRow) => (row.sales_person_id === null ? 2 : row.is_active ? 0 : 1);
  return [...rows].sort((a, b) => rank(a) - rank(b));
}

/** The Dashboard's words and chips for a bill's payment status. */
export function paymentStatusChip(status: string): { label: string; className: string } {
  if (status === 'paid') return { label: 'Paid', className: 'status-chip status-chip--success' };
  if (status === 'partial') return { label: 'Part paid', className: 'status-chip status-chip--pending' };
  return { label: 'Unpaid', className: 'status-chip status-chip--error' };
}

/** `Payment received` shows on Unpaid and Part paid bills, to people who can record payments. */
export function showPaymentReceived(bill: Pick<PersonBill, 'payment_status' | 'balance' | 'ledger_id'>, canRecord: boolean): boolean {
  return canRecord && bill.payment_status !== 'paid' && bill.balance > 0 && Boolean(bill.ledger_id);
}

/** Admin, manager and staff: the roles the payments API lets record a receipt or payment. */
export function canRecordPayments(role: string | null | undefined): boolean {
  return role === 'admin' || role === 'manager' || role === 'staff';
}

/** `Ravi`, `Imran (removed)` or `No sales person`, for the eyebrow and the empty state. */
export function personName(person: PersonFilter, persons: ReportSalesPerson[]): string {
  if (person === 'none') return NO_SALES_PERSON;
  const found = persons.find((candidate) => candidate.id === person);
  return found ? found.name : '';
}

/** The name as the select shows it: `Imran (removed)` for a removed person. */
export function personLabel(person: PersonFilter, persons: ReportSalesPerson[]): string {
  if (person === 'none') return NO_SALES_PERSON;
  const found = persons.find((candidate) => candidate.id === person);
  if (!found) return '';
  return found.is_active ? found.name : `${found.name} (removed)`;
}

/** True when From is after To: the page shows a field error and sends nothing. */
export function isReversedRange(range: DateRange): boolean {
  return Boolean(range.fromDate) && Boolean(range.toDate) && range.fromDate > range.toDate;
}

export const REVERSED_RANGE_MESSAGE = 'Pick a To date on or after the From date.';
export const CREDIT_TDS_HINT = 'Credit notes and TDS also reduce what is still due.';
/** Added to the hint under the list, not shown by the chips: it costs height on a phone. */
export const UNPAID_HINT = 'Unpaid includes part-paid bills.';

/** `Ravi's bills`, `Ravi's unpaid bills`, or `Bills with no sales person` (`Paid bills with …`). */
export function billsTitle(person: PersonFilter, persons: ReportSalesPerson[], status: BillStatusFilter = 'all'): string {
  const kind = status === 'all' ? 'bills' : `${status} bills`;
  if (person === 'none') return `${kind.charAt(0).toUpperCase()}${kind.slice(1)} with no sales person`;
  return `${personName(person, persons)}’s ${kind}`;
}

/**
 * `No bills for Ravi between 1 Nov and 30 Nov.`, or under a chip, with the years:
 * `No unpaid bills for Ravi between 1 Dec 2026 and 7 Dec 2026.`
 */
export function noBillsMessage(
  person: PersonFilter,
  persons: ReportSalesPerson[],
  range: DateRange,
  status: BillStatusFilter = 'all',
): string {
  if (status !== 'all') {
    const who = person === 'none' ? 'with no sales person' : `for ${personLabel(person, persons)}`;
    return `No ${status} bills ${who} between ${fullBetweenLabel(range)}.`;
  }
  if (person === 'none') return `Every bill between ${betweenLabel(range)} has a sales person.`;
  return `No bills for ${personLabel(person, persons)} between ${betweenLabel(range)}.`;
}

// ── Share on WhatsApp (#1551) ────────────────────────────────────────────────

/** Admin and manager only: staff can view and export, but not share. The server checks the same. */
export function canShareReports(role: string | null | undefined): boolean {
  return role === 'admin' || role === 'manager';
}

/** `1 Dec 2026`: always with the year. */
function dayYear(iso: string): string {
  return `${dayMonth(iso)} ${iso.slice(0, 4)}`;
}

const SHARE_BILLS_WORDS: Record<BillStatusFilter, string> = { all: 'bills', paid: 'paid bills', unpaid: 'unpaid bills' };

/** The share dialog's header: `Sales report: Ravi Kumar`. */
export function reportShareLabel(name: string): string {
  return `Sales report: ${name}`;
}

/** The sentence under the dialog title: names the person, dates and filter the link is fixed to. */
export function reportShareIntro(name: string, range: DateRange, status: BillStatusFilter): string {
  return (
    `Anyone with this link can view this report, with no sign-in. It shows ${name}’s ${SHARE_BILLS_WORDS[status]} ` +
    `from ${dayYear(range.fromDate)} to ${dayYear(range.toDate)}, with current figures. ` +
    'Another date range or filter makes a new link. Revoke it here to stop it working.'
  );
}

/**
 * The WhatsApp text above the link. It names the business and the period and has
 * no amount: the page is live, so an amount in the chat would go out of date.
 */
export function reportShareMessage(
  name: string,
  companyName: string | null | undefined,
  range: DateRange,
  status: BillStatusFilter,
): string {
  const business = companyName?.trim();
  const dates = `${dayYear(range.fromDate)} to ${dayYear(range.toDate)}`;
  return [
    `Sales report for ${name}${business ? ` from ${business}` : ''}`,
    status === 'all' ? dates : `${dates}, ${SHARE_BILLS_WORDS[status]}`,
    'Open it to see each bill and download the PDF:',
  ].join('\n');
}

// ── Email PDF (#1551) ────────────────────────────────────────────────────────

/** `Sales report from Sharma Traders: 1 Dec 2026 to 7 Dec 2026 (unpaid bills)`; no bracket for All. The server uses the same words. */
export function reportEmailSubject(
  companyName: string | null | undefined,
  range: DateRange,
  status: BillStatusFilter,
): string {
  const business = companyName?.trim().split(/\s+/).join(' ');
  const head = business ? `Sales report from ${business}` : 'Sales report';
  const tail = status === 'all' ? '' : ` (${SHARE_BILLS_WORDS[status]})`;
  return `${head}: ${dayYear(range.fromDate)} to ${dayYear(range.toDate)}${tail}`;
}

/**
 * The attached PDF's name, the same as Export PDF gives:
 * `sales-report-ravi-kumar-2026-12-01-to-2026-12-07-unpaid.pdf`. Mirrors the server's
 * `pdf_filename`; a name with no Latin letters falls back to `sales-person`.
 */
export function reportPdfFilename(name: string, range: DateRange, status: BillStatusFilter): string {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'sales-person';
  const suffix = status === 'all' ? '' : `-${status}`;
  return `sales-report-${slug}-${range.fromDate || 'start'}-to-${range.toDate || 'today'}${suffix}.pdf`;
}

/** The line under Message: `The PDF (…) is attached.` */
export function reportEmailAttachmentHint(filename: string): string {
  return `The PDF (${filename}) is attached.`;
}

/** Send Email stays off until To is a whole address, as Settings checks it. */
export function reportEmailCanSendTo(to: string): boolean {
  return Boolean(to.trim()) && !salesPersonEmailError(to);
}
