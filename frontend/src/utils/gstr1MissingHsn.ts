import type { Gstr1ValidationError } from '../types/api';

export type MissingHsnExportItem = {
  key: string;
  productId: number | null;
  itemName: string;
  invoiceNumbers: string[];
  /** Active credit notes by bill number; only bills that have one (#1670). */
  creditNotes?: Record<string, string[]>;
  /** Bills from before this return, by number, with the dated notes in it that are against them (#1690). */
  earlierBills?: Record<string, EarlierBill>;
};

export type EarlierBill = {
  billDate: string | null;
  creditNotes: { number: string; date: string | null }[];
};

/** Validate's row for a credit note in this return on a bill from an earlier month (#1690). */
export const EARLIER_BILL_NOTE_MISSING_HSN = 'credit_note_missing_hsn_other_bill';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function dateParts(iso: string): { year: number; month: number; day: number } | null {
  const [year, month, day] = iso.slice(0, 10).split('-').map(Number);
  return year && month >= 1 && month <= 12 && day ? { year, month, day } : null;
}

/** "15 Oct 2026", whatever the browser's locale. */
export function dayMonthYear(iso: string | null | undefined): string {
  const parts = iso ? dateParts(iso) : null;
  return parts ? `${parts.day} ${MONTHS[parts.month - 1].slice(0, 3)} ${parts.year}` : '';
}

/** "October 2026". */
export function monthYear(iso: string | null | undefined): string {
  const parts = iso ? dateParts(iso) : null;
  return parts ? `${MONTHS[parts.month - 1]} ${parts.year}` : '';
}

function addEarlierBill(item: MissingHsnExportItem, error: Gstr1ValidationError, bill: string): void {
  const earlier = { ...item.earlierBills };
  const entry = earlier[bill] ?? { billDate: error.bill_date ?? null, creditNotes: [] };
  const number = error.credit_note_number || error.invoice_number;
  if (number && !entry.creditNotes.some((note) => note.number === number)) {
    entry.creditNotes = [...entry.creditNotes, { number, date: error.credit_note_date ?? null }];
  }
  earlier[bill] = entry;
  item.earlierBills = earlier;
}

/** Groups validation's per-bill-line missing-HSN errors into one row per product. */
export function groupMissingHsnExportItems(errors: Gstr1ValidationError[]): MissingHsnExportItem[] {
  const grouped = new Map<string, MissingHsnExportItem>();

  for (const error of errors) {
    const earlierBill = error.code === EARLIER_BILL_NOTE_MISSING_HSN;
    if (error.code !== 'missing_hsn' && !earlierBill) continue;
    // An earlier bill's row is the note's; the panel lists the bill under the item.
    const billNumber = earlierBill ? error.bill_number || error.invoice_number : error.invoice_number;

    const itemName = (error.item_name || '').trim() || 'an unnamed item';
    const productId = error.product_id ?? null;
    const key = productId === null ? `name:${itemName.toLocaleLowerCase()}` : `product:${productId}`;
    const existing = grouped.get(key);

    const notes = !earlierBill && error.invoice_number && error.credit_note_numbers?.length
      ? { [error.invoice_number]: error.credit_note_numbers }
      : undefined;

    const target = existing ?? {
      key,
      productId,
      itemName,
      invoiceNumbers: [],
    };
    if (billNumber && !target.invoiceNumbers.includes(billNumber)) {
      target.invoiceNumbers.push(billNumber);
    }
    if (notes) target.creditNotes = { ...target.creditNotes, ...notes };
    if (earlierBill && billNumber) addEarlierBill(target, error, billNumber);
    if (!existing) grouped.set(key, target);
  }

  return [...grouped.values()]
    .map((item) => ({
      ...item,
      invoiceNumbers: item.invoiceNumbers.sort((a, b) =>
        a.localeCompare(b, undefined, { numeric: true }),
      ),
    }))
    .sort((a, b) => a.itemName.localeCompare(b.itemName));
}

export function missingHsnExportToast(count: number): string {
  return count === 1
    ? 'GSTR-1 not exported: 1 item needs an HSN/SAC code.'
    : `GSTR-1 not exported: ${count} items need an HSN/SAC code.`;
}

/** HTTP status from an Axios-like error, without coupling this helper to Axios. */
export function getHttpStatusCode(error: unknown): number | null {
  if (!error || typeof error !== 'object') return null;
  const response = (error as { response?: unknown }).response;
  if (!response || typeof response !== 'object') return null;
  const status = (response as { status?: unknown }).status;
  return typeof status === 'number' ? status : null;
}

/** Whether validation found a blocking error other than a missing HSN/SAC code (on a bill or its credit note). */
export function hasOtherBlockingGstr1Errors(errors: Gstr1ValidationError[]): boolean {
  // A credit note's own missing HSN is the same problem as the bill's, so it is not "other".
  // On a bill from an earlier month, the checklist itself lists it (#1690).
  return errors.some(
    (error) =>
      error.severity === 'error' &&
      error.code !== 'missing_hsn' &&
      error.code !== 'credit_note_missing_hsn' &&
      error.code !== EARLIER_BILL_NOTE_MISSING_HSN,
  );
}

export type MissingHsnExportPanelState = {
  items: MissingHsnExportItem[];
  hasOtherBlockingErrors: boolean;
};

/**
 * The export checklist is only a recovery path for a 400 refusal. Keep other
 * blocking validation errors visible alongside the missing-HSN checklist.
 */
export function missingHsnExportPanelState(
  exportStatus: number | null,
  errors: Gstr1ValidationError[],
): MissingHsnExportPanelState | null {
  if (exportStatus !== 400) return null;
  const items = groupMissingHsnExportItems(errors);
  if (items.length === 0) return null;
  return { items, hasOtherBlockingErrors: hasOtherBlockingGstr1Errors(errors) };
}
