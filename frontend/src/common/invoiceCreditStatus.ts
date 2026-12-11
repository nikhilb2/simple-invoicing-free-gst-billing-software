import type { Invoice } from '../types/api';

export type InvoiceCreditStatusMeta = {
  label: string;
  background: string;
  color: string;
};

export const invoiceCreditStatusMeta: Record<Invoice['credit_status'], InvoiceCreditStatusMeta> = {
  not_credited: { label: 'Not credited', background: '#e0f2fe', color: '#075985' },
  partially_credited: { label: 'Partially credited', background: '#fef3c7', color: '#92400e' },
  fully_credited: { label: 'Fully credited', background: '#dcfce7', color: '#166534' },
};

/** A goods return's badge for a bill with nothing left to return (#1600), in place of the credit status. */
export const fullyReturnedMeta: InvoiceCreditStatusMeta = {
  label: 'Fully returned',
  background: '#e2e8f0',
  color: '#334155',
};

export type InvoiceCreditChipContent = {
  text: string;
  /** Where a tap goes: the one note, or the notes list filtered to this bill. */
  to: string;
  meta: InvoiceCreditStatusMeta;
};

/**
 * What the chip on a bill says (#1708), or null when no active note was made against it.
 * Cancelled notes never reach here: the API lists active notes only. A purchase bill's
 * notes are debit notes to the supplier. The amount is this bill's own share (credited_amount), the figure Balance due uses.
 */
export function invoiceCreditChipContent(
  invoice: Pick<Invoice, 'id' | 'voucher_type' | 'credit_status' | 'credit_notes' | 'credited_amount'>,
  formatAmount: (amount: number) => string,
): InvoiceCreditChipContent | null {
  const notes = invoice.credit_notes ?? [];
  if (notes.length === 0) return null;

  const debit = invoice.voucher_type === 'purchase';
  const noun = debit ? 'Debit note' : 'Credit note';
  const nounPlural = debit ? 'debit notes' : 'credit notes';
  const fully = invoice.credit_status === 'fully_credited';
  const to = notes.length === 1 ? `/credit-notes?note=${notes[0].id}` : `/credit-notes?bill=${invoice.id}`;
  const meta = invoiceCreditStatusMeta[fully ? 'fully_credited' : 'partially_credited'];

  let text: string;
  if (fully) {
    const label = debit ? 'Fully debited' : meta.label;
    text = `${label} · ${notes.length === 1 ? notes[0].credit_note_number : `${notes.length} ${nounPlural}`}`;
  } else {
    const total = invoice.credited_amount ?? notes.reduce((sum, note) => sum + note.total_amount, 0);
    const verb = debit ? 'debited' : 'credited';
    text = notes.length === 1
      ? `${noun} ${notes[0].credit_note_number} · ${formatAmount(total)} ${verb}`
      : `${notes.length} ${nounPlural} · ${formatAmount(total)} ${verb}`;
  }
  return { text, to, meta };
}
