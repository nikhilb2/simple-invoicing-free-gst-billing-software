import { formatDate } from './formatting';
import { toIsoDate } from './dateRanges';
import type { InvoiceExportFilters, VoucherTypeFilter } from '../features/invoices/api';

/** The export dialog's period (#1579). Weeks run Monday to Sunday. */
export type ExportPeriodKey = 'this_week' | 'last_week' | 'this_month' | 'last_month' | 'this_fy' | 'custom';

export type ExportRange = { from: string; to: string };

export const EXPORT_PERIODS: { key: ExportPeriodKey; label: string }[] = [
  { key: 'this_week', label: 'This week' },
  { key: 'last_week', label: 'Last week' },
  { key: 'this_month', label: 'This month' },
  { key: 'last_month', label: 'Last month' },
  { key: 'this_fy', label: 'This financial year' },
  { key: 'custom', label: 'Custom' },
];

/** Monday to Sunday, `weeksBack` weeks before the week `today` falls in. */
export function weekRange(today: Date, weeksBack = 0): ExportRange {
  const sinceMonday = (today.getDay() + 6) % 7;
  const monday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - sinceMonday - 7 * weeksBack);
  const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6);
  return { from: toIsoDate(monday), to: toIsoDate(sunday) };
}

/** Calendar month, `monthsBack` months before the one `today` falls in. */
export function monthRange(today: Date, monthsBack = 0): ExportRange {
  const first = new Date(today.getFullYear(), today.getMonth() - monthsBack, 1);
  const last = new Date(first.getFullYear(), first.getMonth() + 1, 0);
  return { from: toIsoDate(first), to: toIsoDate(last) };
}

export type QuickRangePreset = 'today' | 'this_week' | 'last_week' | 'this_month' | 'prev_month';

/** The Filters panel's Quick range buttons (the FY one needs the company's year, so it is not here). */
export function quickRange(preset: QuickRangePreset, today: Date = new Date()): ExportRange {
  switch (preset) {
    case 'today': return { from: toIsoDate(today), to: toIsoDate(today) };
    case 'this_week': return weekRange(today);
    case 'last_week': return weekRange(today, 1);
    case 'this_month': return monthRange(today);
    case 'prev_month': return monthRange(today, 1);
  }
}

type FinancialYearDates = { start_date: string; end_date: string } | null | undefined;

/** The dates behind a chip. `null` for This financial year without an active one, and for Custom. */
export function rangeForPeriod(key: ExportPeriodKey, fy: FinancialYearDates, today: Date = new Date()): ExportRange | null {
  switch (key) {
    case 'this_week': return weekRange(today);
    case 'last_week': return weekRange(today, 1);
    case 'this_month': return monthRange(today);
    case 'last_month': return monthRange(today, 1);
    case 'this_fy': return fy ? { from: fy.start_date.slice(0, 10), to: fy.end_date.slice(0, 10) } : null;
    default: return null;
  }
}

export type ExportPeriodState = { key: ExportPeriodKey; from: string; to: string };

/**
 * The filters the count and the download use. Once the period has dates it is the only scope:
 * the screen's financial year would AND with it and cut off e.g. Last month in April.
 */
export function exportFiltersFor(filters: InvoiceExportFilters, period: ExportPeriodState): InvoiceExportFilters {
  const dated = Boolean(period.from || period.to);
  return {
    ...filters,
    financialYearId: dated ? undefined : filters.financialYearId,
    dateFrom: period.from || undefined,
    dateTo: period.to || undefined,
  };
}

/**
 * Where the dialog opens: the period the list already shows. The matching chip if the list's
 * From/To is one of them, Custom with those dates if not, This financial year if the list has
 * no dates.
 */
export function initialExportPeriod(
  listFrom: string,
  listTo: string,
  fy: FinancialYearDates,
  today: Date = new Date(),
): ExportPeriodState {
  if (!listFrom && !listTo) {
    const range = rangeForPeriod('this_fy', fy, today);
    if (range) return { key: 'this_fy', ...range };
    return { key: 'custom', from: '', to: '' };
  }
  for (const { key } of EXPORT_PERIODS) {
    const range = rangeForPeriod(key, fy, today);
    if (range && range.from === listFrom && range.to === listTo) return { key, ...range };
  }
  return { key: 'custom', from: listFrom, to: listTo };
}

/** `01-12-2026 to 31-12-2026`, as dates read on the bills. */
export function periodLabel(from: string, to: string): string {
  return `${formatDate(from)} to ${formatDate(to)}`;
}

/** `4 bills in this period`. */
export function billCountLine(count: number): string {
  return `${count} ${count === 1 ? 'bill' : 'bills'} in this period`;
}

export type ExportScreenFilters = {
  search: string;
  voucherType: VoucherTypeFilter;
  showCancelled: boolean;
  productFiltered: boolean;
};

/** `Also uses the search and filters on the screen: Sales only, cancelled bills not shown.` */
export function screenFiltersHint(filters: ExportScreenFilters): string {
  const parts = [
    filters.voucherType === 'sales' ? 'Sales only' : filters.voucherType === 'purchase' ? 'Purchases only' : 'Sales and purchases',
    filters.showCancelled ? 'cancelled bills included' : 'cancelled bills not shown',
  ];
  if (filters.productFiltered) parts.push('one product');
  const search = filters.search.trim();
  if (search) parts.push(`search “${search}”`);
  return `Also uses the search and filters on the screen: ${parts.join(', ')}.`;
}

export type ExportChoice = 'csv' | 'excel';
export const EXPORT_CHOICE_KEY = 'invoice-export-choice';

/** The last choice, or Summary (CSV) the first time (or when storage is blocked). */
export function readExportChoice(): ExportChoice {
  try {
    return window.localStorage.getItem(EXPORT_CHOICE_KEY) === 'excel' ? 'excel' : 'csv';
  } catch {
    return 'csv';
  }
}

export function storeExportChoice(choice: ExportChoice): void {
  try {
    window.localStorage.setItem(EXPORT_CHOICE_KEY, choice);
  } catch {
    // Storage is blocked or full: the choice is just not remembered.
  }
}

export const EXPORT_FAILED = 'Couldn’t download the file. Check your internet and try again.';
export const EXPORT_DONE: Record<ExportChoice, string> = {
  csv: 'Invoice CSV downloaded.',
  excel: 'Invoice details downloaded.',
};
