import type { DiscountMode } from '../../types/api';
import formatCurrency from '../../utils/formatting';

/** The texts of the composer's totals block (#1154), in components/ComposerTotals.tsx. */

/** The bill discount's amount box. */
export const BILL_DISCOUNT_ID = 'invoice-bill-discount';

/** A signed amount with a real minus, as the totals block shows it: "−₹50.00". */
export function signedCurrency(value: number, currencyCode: string): string {
  const rounded = Math.round(value * 100) / 100;
  return `${rounded < 0 ? '−' : ''}${formatCurrency(Math.abs(rounded), currencyCode)}`;
}

/** The hint under Total while a before-GST discount is on (#1154). */
export function billDiscountHint(gstRates: number[]): string {
  return new Set(gstRates).size > 1
    ? 'GST is charged on the amount after the discount, shared across the items by their value.'
    : 'GST is charged on the amount after the discount.';
}

/** The note on a document saved before #1154 with its discount after GST, opened for editing. */
export function oldDocumentNote(noun: 'invoice' | 'quotation', switched: boolean, totals?: { from: string; to: string }): string {
  if (!switched) return `This ${noun} was saved with the discount taken after GST, so its totals stay as they were.`;
  return `The discount now comes off before GST. The total changes from ${totals?.from} to ${totals?.to} when you update.`;
}

/** The note on a new invoice copied from a document that took its discount after GST. */
export function copiedDocumentNote(
  source: 'quotation' | 'invoice',
  fromTotal: string,
  toTotal: string,
  discount?: { was: string; now: string },
): string {
  const subject = source === 'quotation' ? 'The quotation' : 'The invoice you copied';
  const note = `${subject} took the discount after GST (total ${fromTotal}). This invoice takes it before GST, so its total is ${toTotal}.`;
  return discount ? `${note} ${copiedDiscountSentence(discount.was, discount.now)}` : note;
}

/** Said on a copy whose flat discount was above the subtotal, so it came down to the subtotal. */
export function copiedDiscountSentence(was: string, now: string): string {
  return `The old bill's discount was ${was}. It's now ${now}, the most it can be before GST.`;
}

/**
 * The bill discount a copy of a document starts with (#1154), as the server works it
 * out (`copied_discount_value` in backend/src/services/document_totals.py). A copy
 * takes the discount before GST, where a flat amount can be no more than the
 * subtotal; one saved after GST could be up to its total with GST, so it comes down
 * to the subtotal, its taxable value. Anything else is copied as it is.
 */
export function copiedDiscountValue(document: {
  discount_type?: string | null;
  discount_value?: number | null;
  discount_mode?: DiscountMode;
  taxable_amount: number;
}): number | null {
  if (document.discount_value == null) return null;
  const value = Number(document.discount_value);
  if ((document.discount_mode ?? 'after_tax') !== 'after_tax' || document.discount_type !== 'net') return value;
  return Math.min(value, Math.round(Number(document.taxable_amount) * 100) / 100);
}
