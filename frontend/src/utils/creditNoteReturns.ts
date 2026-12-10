/**
 * What is left to return on a bill line (#1600).
 *
 * The invoice list sends each line's `returned_quantity`: the units active
 * credit notes, other than discount notes, already took back. A goods return
 * can only bring back what is left, so the form starts the quantity there and
 * caps it there; the server refuses anything more. A discount note is limited
 * by value, not quantity, and reads none of this.
 */
import type { InvoiceItem } from '../types/api';

type ReturnedLine = Pick<InvoiceItem, 'quantity' | 'returned_quantity'>;

/** Units already returned; an older response without the field counts as none (the server still checks). */
export function returnedQuantity(item: ReturnedLine): number {
  return Number(item.returned_quantity || 0);
}

/** Sold − returned, never below 0, rounded to 3 decimals (some items sell in fractions). */
export function leftToReturn(item: ReturnedLine): number {
  const left = Math.round((Number(item.quantity || 0) - returnedQuantity(item)) * 1000) / 1000;
  return left > 0 ? left : 0;
}

/** A bill with nothing left on any line cannot be picked for a goods return. */
export function isFullyReturned(invoice: { items: ReturnedLine[] }): boolean {
  return invoice.items.length > 0 && invoice.items.every((item) => leftToReturn(item) === 0);
}

/** The text of the line's second meta row: `Sold 3 · Returned 1 · ` (then `Left 2`, in bold). */
export function soldReturnedText(item: ReturnedLine): string {
  return `Sold ${Number(item.quantity || 0)} · Returned ${returnedQuantity(item)} · `;
}

/**
 * The typed quantities, with each untouched typed line starting at what is
 * left. A line the user cleared keeps its empty string; a line with nothing
 * left, or a serial line (its quantity is the serials ticked), gets none.
 * Unticking a bill or switching the note type drops the typed values, so the
 * line starts fresh at what is left again.
 */
export function withLeftDefaults(
  quantities: Record<string, string>,
  lines: { quantityKey: string; serialLine: boolean; item: ReturnedLine }[],
): Record<string, string> {
  let next = quantities;
  for (const line of lines) {
    if (line.serialLine || line.quantityKey in quantities) continue;
    const left = leftToReturn(line.item);
    if (left === 0) continue;
    if (next === quantities) next = { ...quantities };
    next[line.quantityKey] = String(left);
  }
  return next;
}
