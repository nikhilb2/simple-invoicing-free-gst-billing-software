import { formatDate } from './formatting';

/**
 * The same rule as `section34_warning` in backend/src/services/credit_note_deadline.py:
 * a credit note stops reducing GST after 30 November of the year the sale's
 * financial year ends in (April to March), judged on the note's date.
 */

/** The last day (YYYY-MM-DD) a note for this sale can reduce GST, or null for no usable date. */
export function gstDeadline(invoiceDate: string | null | undefined): string | null {
  const match = /^(\d{4})-(\d{2})-\d{2}/.exec(invoiceDate ?? '');
  if (!match) return null;
  const endYear = Number(match[1]) + (Number(match[2]) >= 4 ? 1 : 0);
  if (endYear > 9999) return null;
  return `${String(endYear).padStart(4, '0')}-11-30`;
}

/** True when a note dated `noteDate` (YYYY-MM-DD) is after the sale's deadline. The deadline day itself is on time. */
export function isPastGstDeadline(noteDate: string, invoiceDate: string | null | undefined): boolean {
  const deadline = gstDeadline(invoiceDate);
  return Boolean(noteDate) && deadline !== null && noteDate > deadline;
}

export interface DeadlineInvoice {
  id: number;
  invoice_number?: string | null;
  invoice_date?: string | null;
}

/**
 * The ticked invoices the note really credits. The server counts an invoice only when one of
 * the note's items names it, and an item has a quantity (or, for a discount note, an amount)
 * above 0: a ticked invoice whose lines are all 0 is not credited and moves no GST.
 */
export function invoicesBeingCredited<T extends { id: number }>(
  ticked: readonly T[],
  items: readonly { invoice_id: number }[],
): T[] {
  const credited = new Set(items.map((item) => item.invoice_id));
  return ticked.filter((invoice) => credited.has(invoice.id));
}

export interface LateNoteWarning {
  /** The bold first sentence. */
  headline: string;
  /** The rest of the box. */
  body: string;
}

export const LATE_NOTE_HEADLINE = 'This credit note won’t reduce your GST.';

/**
 * What the form says before saving (#1808), or null when no ticked invoice is past
 * its deadline on the note's date. Never for a supplier's (inward) note: it is
 * their document and nothing of ours is filed.
 */
export function lateNoteWarning(
  noteDate: string,
  ticked: DeadlineInvoice[],
  customerName: string,
  direction: 'outward' | 'inward' = 'outward',
): LateNoteWarning | null {
  if (direction === 'inward') return null;
  const late = ticked.filter((invoice) => isPastGstDeadline(noteDate, invoice.invoice_date));
  if (late.length === 0) return null;
  const others = ticked.length - late.length;
  const owes = `The note still lowers what ${customerName} owes you.`;
  let body: string;
  if (late.length === 1) {
    const label = late[0].invoice_number || `#${late[0].id}`;
    const deadline = formatDate(gstDeadline(late[0].invoice_date));
    const past = `${label} is past its GST deadline, ${deadline}.`;
    if (others === 0) body = `${past} ${owes}`;
    else if (others === 1) body = `${past} Make a separate note for the other invoice, so that one still does.`;
    else body = `${past} Make a separate note for the other invoices, so those still do.`;
  } else if (others === 0) {
    body = `These invoices are past their GST deadline. ${owes}`;
  } else {
    body = `${late.length} of these invoices are past their GST deadline. Make a separate note for the others, so those still do.`;
  }
  return { headline: LATE_NOTE_HEADLINE, body };
}
