import type { LedgerStatementEntry } from '../types/api';
import formatCurrency, { plural } from './formatting';
import { paymentStatusChip } from './paymentStatus';

/**
 * The bill rows of a ledger statement (#1943): what each one is called, its
 * Paid / Part paid / Unpaid chip, and the All / Unpaid / Paid filter.
 */
export type StatementFilter = 'all' | 'unpaid' | 'paid';

export const STATEMENT_FILTER_OPTIONS: { value: StatementFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'unpaid', label: 'Unpaid' },
  { value: 'paid', label: 'Paid' },
];

/** The supplier's own number when the bill has one, otherwise ours. */
export function billNumber(
  bill: { supplier_invoice_number?: string | null },
  ourNumber: string | null | undefined,
): string | null {
  return bill.supplier_invoice_number || ourNumber || null;
}

/** Our number, only when the title shows the supplier's instead. */
export function ourNumberBeside(entry: LedgerStatementEntry): string | null {
  return entry.supplier_invoice_number ? entry.reference_number || null : null;
}

/**
 * `Paid`, `Part paid · ₹2,720.00 left` or `Unpaid`. With `showLeft` (under a
 * filter, where the running balance is hidden) Unpaid says its amount too.
 * Null for a row that is not a bill.
 */
export function billStatusChip(
  entry: LedgerStatementEntry,
  currencyCode: string,
  showLeft = false,
): { label: string; className: string } | null {
  if (entry.entry_type !== 'invoice' || !entry.payment_status) return null;
  const chip = paymentStatusChip(entry.payment_status);
  const saysLeft = entry.payment_status === 'partial' || (showLeft && entry.payment_status === 'unpaid');
  if (!saysLeft) return chip;
  return { ...chip, label: `${chip.label} · ${formatCurrency(entry.remaining_amount ?? 0, currencyCode)} left` };
}

/** Unpaid keeps part-paid bills too; both filters drop every row that is not a bill. */
export function filterStatementEntries(
  entries: LedgerStatementEntry[],
  filter: StatementFilter,
): LedgerStatementEntry[] {
  if (filter === 'all') return entries;
  return entries.filter((entry) => {
    if (entry.entry_type !== 'invoice' || !entry.payment_status) return false;
    return (entry.payment_status === 'paid') === (filter === 'paid');
  });
}

function leftOn(bills: LedgerStatementEntry[]): number {
  // Added in paise, so 0.10 + 0.20 stays 0.30.
  return bills.reduce((total, bill) => total + Math.round((bill.remaining_amount ?? 0) * 100), 0) / 100;
}

/**
 * The line above a filtered list: `2 unpaid bills · ₹6,080.00 left to pay`
 * (`left to collect` on sales) or `3 paid bills`. A party that is both customer
 * and supplier gets both amounts, since one is not set off against the other.
 * Null for All, and when nothing matches.
 */
export function statementFilterSummary(
  bills: LedgerStatementEntry[],
  filter: StatementFilter,
  currencyCode: string,
): string | null {
  if (filter === 'all' || bills.length === 0) return null;
  const count = plural(bills.length, `${filter} bill`);
  if (filter === 'paid') return count;

  const purchases = bills.filter((bill) => bill.voucher_type === 'Purchase');
  const sales = bills.filter((bill) => bill.voucher_type !== 'Purchase');
  const parts = [count];
  if (sales.length > 0) parts.push(`${formatCurrency(leftOn(sales), currencyCode)} left to collect`);
  if (purchases.length > 0) parts.push(`${formatCurrency(leftOn(purchases), currencyCode)} left to pay`);
  return parts.join(' · ');
}
