import { plural } from './formatting';
import { fyName } from './fyDateWarning';

/** The line under the dashboard title, up to its Analytics link. The figures ignore the selected financial year. */
export function allDatesCopy(fyLabel?: string): string {
  if (!fyLabel) return 'All dates. For one period, open';
  return `All dates, not only ${fyName(fyLabel)}. For one year, open`;
}

/** The line under the dashboard's Net sales figure, which has no date filter and subtracts credit notes. */
export function netSalesCopy(salesInvoiceCount: number): string {
  return `${plural(salesInvoiceCount, 'sales invoice')}, all dates, less credit notes.`;
}

/** The line under the dashboard's Avg invoice figure, which is worked out before credit notes. */
export function averageInvoiceCopy(salesInvoiceCount: number): string {
  if (salesInvoiceCount === 0) return 'No sales invoices yet.';
  return `Average of ${plural(salesInvoiceCount, 'sales invoice')}, before credit notes.`;
}
