/**
 * The serial numbers on a credit note return (#1603).
 *
 * A return over a serial-tracked item has to name the units coming back, one
 * per unit, and each must have gone out on the bill being credited and still be
 * with the customer. The form lists the serials the bill sold, works out each
 * one's state from the product's units, and lets the user tick only the ones
 * that can come back. The credited quantity is the number ticked, so it can
 * never disagree with the serials sent.
 */
import type { Serial } from '../features/serials/types';
import type { CreditNoteItemCreate, CreditNoteDirection, InvoiceItem } from '../types/api';

export const SERIALS_HEADING = 'Which ones are coming back?';
export const SERIALS_HINT_EMPTY = 'Tick at least one to include it in this note. Credit qty follows what you tick.';
export const SERIALS_HINT_TICKED = 'Credit qty follows what you tick.';
export const SERIALS_ALL_RETURNED = 'Every unit on this bill has already been returned.';
export const SERIALS_LOAD_FAILED = "Couldn't load the serial numbers for this item.";
// The supplier side (#1608): the same list, with its own words where "returned" would be wrong.
export const SERIALS_HEADING_SUPPLIER = 'Which ones are going back to the supplier?';
export const SERIALS_NONE_LEFT_SUPPLIER = 'None of the units on this bill can go back to the supplier.';

/** The heading and the "nothing left to tick" line for a note's direction. */
export function serialsCopy(direction: CreditNoteDirection): { heading: string; noneLeft: string } {
  return direction === 'inward'
    ? { heading: SERIALS_HEADING_SUPPLIER, noneLeft: SERIALS_NONE_LEFT_SUPPLIER }
    : { heading: SERIALS_HEADING, noneLeft: SERIALS_ALL_RETURNED };
}

/** One serial the bill sold, as the form shows it. */
export type CreditSerialRow = {
  serialNumber: string;
  /** Still with the customer, sold on this bill: the only state that can come back. */
  tickable: boolean;
  /** Why it can't be ticked, shown beside the number. */
  detail: string | null;
};

/**
 * Whether a credit note line takes its quantity from ticked serial numbers.
 *
 * Only a return moves serials (a discount note takes none), to a customer or
 * back to a supplier (#1608). A line billed before tracking was switched
 * on (`serials_applied === false`) carries none and keeps its quantity box.
 * The page loads only part of the product list, so a product that is not
 * loaded (`trackSerials: null`) is judged by whether the bill line has serials.
 */
export function isSerialReturnLine({
  creditNoteType,
  trackSerials,
  item,
}: {
  creditNoteType: 'return' | 'discount';
  /** Kept so callers can pass the note's direction; serials move on either side. */
  direction?: CreditNoteDirection;
  /** The product's current setting, or null when the product is not in the loaded list. */
  trackSerials: boolean | null;
  item: Pick<InvoiceItem, 'serial_numbers' | 'serials_applied'>;
}): boolean {
  if (creditNoteType !== 'return') return false;
  if (item.serials_applied === false) return false;
  // A loaded product decides: tracking off means a typed quantity, even if the
  // bill line kept its serials. Only an unloaded product falls back to the bill.
  if (trackSerials !== null) return trackSerials;
  return (item.serial_numbers?.length ?? 0) > 0;
}

/** The credit note number a return stamped on a unit ("Returned on credit note CN-2026-002"). */
export function returnedOnNoteNumber(note: string | null | undefined): string | null {
  const match = /^Returned on credit note (\S+)$/.exec((note ?? '').trim());
  return match ? match[1] : null;
}

/**
 * The bill's serials, in the bill's order, with what each one can do now.
 *
 * `billSerials` is the line's `serial_numbers`: every unit that went out on it,
 * including ones already returned. `units` is every live unit of the product.
 * A unit is tickable only when it is `sold` on this very invoice; `in_stock`
 * means it came back; `sold` on another invoice means it was sold again. A unit
 * missing from the list (written off since) cannot come back either.
 */
export function creditSerialRows(
  billSerials: string[],
  units: Serial[],
  invoiceId: number,
  direction: CreditNoteDirection = 'outward',
): CreditSerialRow[] {
  if (direction === 'inward') return supplierSerialRows(billSerials, units, invoiceId);
  const byNumber = new Map(units.map((unit) => [unit.serial_number.toUpperCase(), unit]));
  return billSerials.map((serialNumber) => {
    const unit = byNumber.get(serialNumber.toUpperCase());
    if (!unit) {
      return { serialNumber, tickable: false, detail: 'No longer in stock' };
    }
    if (unit.status === 'sold' && unit.sales_invoice?.id === invoiceId) {
      return { serialNumber, tickable: true, detail: null };
    }
    if (unit.status === 'sold' && unit.sales_invoice) {
      return {
        serialNumber,
        tickable: false,
        detail: `Now sold on ${unit.sales_invoice.invoice_number || `#${unit.sales_invoice.id}`}`,
      };
    }
    const noteNumber = returnedOnNoteNumber(unit.note);
    return { serialNumber, tickable: false, detail: noteNumber ? `Returned on ${noteNumber}` : 'Already returned' };
  });
}

/** The note a supplier return stamped on a unit ("Returned to supplier on credit note DN-2026-001"). */
export function sentBackNoteNumber(note: string | null | undefined): string | null {
  const match = /^Returned to supplier on credit note (\S+)$/.exec((note ?? '').trim());
  return match ? match[1] : null;
}

/**
 * The units a purchase bill brought in, in the bill's order (#1608).
 *
 * `units` must include voided ones: a unit sent back to the supplier is voided.
 * Only an `in_stock` unit that came in on this very bill can go back.
 */
function supplierSerialRows(billSerials: string[], units: Serial[], invoiceId: number): CreditSerialRow[] {
  // Only this bill's units: the same number on another bill (a cancelled and re-entered bill) must not shadow them.
  const byNumber = new Map(
    units.filter((unit) => unit.purchase_invoice?.id === invoiceId).map((unit) => [unit.serial_number.toUpperCase(), unit]),
  );
  return billSerials.map((serialNumber) => {
    const unit = byNumber.get(serialNumber.toUpperCase());
    if (unit?.status === 'in_stock') {
      return { serialNumber, tickable: true, detail: null };
    }
    if (unit?.status === 'sold') {
      const sale = unit.sales_invoice;
      return {
        serialNumber,
        tickable: false,
        detail: sale ? `Now sold on ${sale.invoice_number || `#${sale.id}`}` : 'Now sold',
      };
    }
    if (unit?.status === 'void' && /^Returned to supplier/.test((unit.note ?? '').trim())) {
      const noteNumber = sentBackNoteNumber(unit.note);
      return { serialNumber, tickable: false, detail: noteNumber ? `Sent back on ${noteNumber}` : 'Already sent back' };
    }
    return { serialNumber, tickable: false, detail: 'No longer in stock' };
  });
}

/** The ticks that are still allowed once the list has been refreshed. */
export function keepTickable(picked: string[], rows: CreditSerialRow[]): string[] {
  const tickable = new Set(rows.filter((row) => row.tickable).map((row) => row.serialNumber));
  return picked.filter((serialNumber) => tickable.has(serialNumber));
}

/** "1 of 2 ticked": counts only the serials that can be ticked. */
export function tickedCounter(picked: string[], rows: CreditSerialRow[]): string {
  const tickable = rows.filter((row) => row.tickable).length;
  return `${picked.length} of ${tickable} ticked`;
}

/**
 * The serial the server refused, when it is one of this line's.
 *
 * Every refusal about a single unit opens with `Serial <code> ...` (for
 * example "Serial X did not go out on INV-2026-002"), so the code is read off
 * that opening and matched case-insensitively against the line's serials.
 */
export function refusedSerial(message: string, lineSerials: string[]): string | null {
  const match = /^Serial (\S+) /.exec(message.trim());
  if (!match) return null;
  const code = match[1].toUpperCase();
  return lineSerials.find((serialNumber) => serialNumber.toUpperCase() === code) ?? null;
}

export function refusedSerialMessage(
  serialNumber: string,
  direction: CreditNoteDirection = 'outward',
  serverMessage = '',
): string {
  if (direction === 'inward') {
    const tail = 'The list is updated; tick the ones going back.';
    if (/^Serial \S+ has already been sold/.test(serverMessage.trim())) {
      const sale = /has already been sold on (\S+?)\.(?:\s|$)/.exec(serverMessage)?.[1];
      return `${serialNumber} can't go back to the supplier: it was sold${sale ? ` on ${sale}` : ''}. Cancel that sale first. ${tail}`;
    }
    return `${serialNumber} can't go back to the supplier: it was already sent back on another note. ${tail}`;
  }
  return `${serialNumber} can't be returned: it was already returned on another note. The list is updated; tick the ones coming back.`;
}

type ReturnLine = {
  invoiceId: number;
  invoiceItemId: number;
  quantityKey: string;
  serialLine: boolean;
};

/** The quantity a return line credits, as the typed string the line validates. */
export function returnLineQuantity(
  line: Pick<ReturnLine, 'quantityKey' | 'serialLine'>,
  quantities: Record<string, string>,
  ticks: Record<string, string[]>,
): string {
  if (!line.serialLine) return quantities[line.quantityKey] ?? '';
  const ticked = ticks[line.quantityKey]?.length ?? 0;
  return ticked > 0 ? String(ticked) : '';
}

/**
 * The return lines to send: a serial line sends what is ticked, with the
 * quantity equal to the count; any other line sends its typed quantity. A
 * line with nothing to give back is left out.
 */
export function returnPayloadItems(
  lines: ReturnLine[],
  quantities: Record<string, string>,
  ticks: Record<string, string[]>,
): CreditNoteItemCreate[] {
  return lines
    .map((line): CreditNoteItemCreate => {
      const quantity = Number(returnLineQuantity(line, quantities, ticks) || 0);
      const item: CreditNoteItemCreate = {
        invoice_id: line.invoiceId,
        invoice_item_id: line.invoiceItemId,
        quantity,
      };
      if (line.serialLine) {
        item.serial_numbers = [...(ticks[line.quantityKey] ?? [])];
      }
      return item;
    })
    .filter((item) => Number.isFinite(item.quantity) && (item.quantity ?? 0) > 0);
}
