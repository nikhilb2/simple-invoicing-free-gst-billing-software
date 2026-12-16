import type { InvoiceFormItem } from '../pages/invoices/types';
import { createItem } from '../pages/invoices/types';
import { defaultValidUntil } from './quotationDraft';

/**
 * The unfinished new invoice kept for the composer (#870, step 1).
 *
 * Only what the user typed or picked is kept. The bill number is never kept (it
 * is always the next one from the server), and the date only when the user
 * changed it, so a draft that comes back tomorrow is dated tomorrow.
 */

/** The form key in `form_draft:<user>:<company>:<form>`. */
export const NEW_INVOICE_DRAFT_FORM = 'invoice:new';
/** A purchase bill has its own kept draft (#870, step 2). */
export const NEW_PURCHASE_DRAFT_FORM = 'invoice:new:purchase';

/** A quotation and a proforma invoice each have their own kept draft (#870, step 3). */
export const NEW_QUOTATION_DRAFT_FORM = 'invoice:new:quotation';
export const NEW_PROFORMA_DRAFT_FORM = 'invoice:new:proforma';

/** The Bill types that keep a draft. Payment and Receipt keep none. */
export type DraftKind = 'sales' | 'purchase' | 'quotation' | 'proforma';

export function draftKindOf(voucherType: string): DraftKind | null {
  return voucherType === 'sales' || voucherType === 'purchase' || voucherType === 'quotation' || voucherType === 'proforma'
    ? voucherType
    : null;
}

/** A quotation or a proforma invoice: the two kinds with a Valid until. */
export function isOfferKind(kind: DraftKind): kind is 'quotation' | 'proforma' {
  return kind === 'quotation' || kind === 'proforma';
}

/**
 * Between an offer (quotation or proforma) and a bill (sales or purchase) is a move to another
 * composer, not a Bill type change (#1763): the form is cleared and the destination's own kept
 * draft comes back. Lines only follow a switch within the same composer.
 */
export function switchesComposer(from: DraftKind, to: DraftKind): boolean {
  return isOfferKind(from) !== isOfferKind(to);
}

export function draftFormName(kind: DraftKind): string {
  switch (kind) {
    case 'purchase': return NEW_PURCHASE_DRAFT_FORM;
    case 'quotation': return NEW_QUOTATION_DRAFT_FORM;
    case 'proforma': return NEW_PROFORMA_DRAFT_FORM;
    default: return NEW_INVOICE_DRAFT_FORM;
  }
}

/** The notice title: the sales one is unchanged. */
export function keptNoticeTitle(kind: DraftKind): string {
  switch (kind) {
    case 'purchase': return 'We kept your unfinished purchase bill';
    case 'quotation': return 'We kept your unfinished quotation';
    case 'proforma': return 'We kept your unfinished proforma invoice';
    default: return 'We kept your unfinished bill';
  }
}

/** What the line under Bill type calls the form left (#1810): a bill, a quotation or a proforma. */
export function keptTypeNoun(kind: DraftKind): string {
  switch (kind) {
    case 'quotation': return 'quotation';
    case 'proforma': return 'proforma';
    default: return 'bill';
  }
}

export type NewInvoiceDraftLine = {
  productId: string;
  quantity: string;
  unit_price: string;
  description: string;
  discount_type: InvoiceFormItem['discount_type'];
  discount_value: string;
  serials: string[];
};

export type NewInvoiceDraft = {
  ledgerId: string;
  lines: NewInvoiceDraftLine[];
  referenceNotes: string;
  /** ISO date, only when the user changed it from today's. */
  invoiceDate: string | null;
  /** Purchase drafts only: the Supplier Invoice #. */
  supplierInvoiceNumber?: string;
  /**
   * Quotation and proforma drafts only: the Valid until the owner picked, exactly as picked
   * ("" is a picked blank). Null while it was left at its default, which is worked out again
   * from the restored date.
   */
  validUntil?: string | null;
};

/** The parts of the composer the draft is built from. */
export type NewInvoiceFormState = {
  ledgerId: string;
  items: InvoiceFormItem[];
  referenceNotes: string;
  invoiceDate: string;
  /** Purchase bills only. */
  supplierInvoiceNumber?: string;
  /** Quotation and proforma only: the picked Valid until, null while it is still the default. */
  validUntil?: string | null;
  /** The date the composer opened with; a date equal to it is not a user's change. */
  today: string;
};

function keptLine(item: InvoiceFormItem): NewInvoiceDraftLine {
  return {
    productId: item.productId,
    quantity: item.quantity,
    unit_price: item.unit_price,
    description: item.description,
    discount_type: item.discount_type,
    discount_value: item.discount_value,
    serials: item.serials,
  };
}

/** A line only counts once it has an item: a typed name that is not saved is not kept. */
export function newInvoiceDraftFrom(state: NewInvoiceFormState, kind: DraftKind = 'sales'): NewInvoiceDraft {
  const draft: NewInvoiceDraft = {
    ledgerId: state.ledgerId,
    lines: state.items.filter((item) => item.productId !== '').map(keptLine),
    // Reference Notes are not shown on a purchase bill: a purchase draft never keeps them.
    referenceNotes: kind === 'purchase' ? '' : state.referenceNotes,
    invoiceDate: state.invoiceDate && state.invoiceDate !== state.today ? state.invoiceDate : null,
  };
  if (kind === 'purchase') draft.supplierInvoiceNumber = state.supplierInvoiceNumber ?? '';
  if (isOfferKind(kind)) draft.validUntil = state.validUntil ?? null;
  return draft;
}

/**
 * Whether a Bill type switch brings the other type's kept bill back: only when
 * nothing real is on screen (judged as the type being left). With real input on
 * screen nothing is restored and nothing on screen is replaced.
 */
export function restoresOnSwitch(state: NewInvoiceFormState, from: DraftKind): boolean {
  return !hasRealInput(newInvoiceDraftFrom(state, from));
}

/** Real input: a customer or supplier, or a line with an item, or notes, or a Supplier Invoice #. The date alone never counts. */
export function hasRealInput(draft: NewInvoiceDraft): boolean {
  return draft.ledgerId !== '' || draft.lines.length > 0 || draft.referenceNotes.trim() !== ''
    || (draft.supplierInvoiceNumber ?? '').trim() !== '';
}

/**
 * Whether the form on screen is really kept: it has real input, and what the browser holds under
 * its Bill type is exactly it. Read after the pending write, so a change made a moment ago counts;
 * blocked storage, a write that never happened or a different kept form say no (#1810).
 */
export function draftIsKept(onScreen: NewInvoiceDraft, stored: unknown): boolean {
  return hasRealInput(onScreen) && isDraftLike(stored)
    && newInvoiceDraftSnapshot(stored) === newInvoiceDraftSnapshot(onScreen);
}

/** Equal for two drafts exactly when the user has changed nothing between them. */
export function newInvoiceDraftSnapshot(draft: NewInvoiceDraft): string {
  return JSON.stringify(draft);
}

function isDraftLike(value: unknown): value is NewInvoiceDraft {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return typeof v.ledgerId === 'string'
    && typeof v.referenceNotes === 'string'
    && (v.invoiceDate === null || typeof v.invoiceDate === 'string')
    && (v.supplierInvoiceNumber === undefined || typeof v.supplierInvoiceNumber === 'string')
    && (v.validUntil === undefined || v.validUntil === null || typeof v.validUntil === 'string')
    && Array.isArray(v.lines)
    && v.lines.every((line) => line && typeof line === 'object' && typeof (line as Record<string, unknown>).productId === 'string');
}

export type RestoredNewInvoice = {
  ledgerId: string;
  items: InvoiceFormItem[];
  nextItemId: number;
  referenceNotes: string;
  /** Purchase bills only; empty otherwise. */
  supplierInvoiceNumber: string;
  /** Null: keep today's date. */
  invoiceDate: string | null;
  /** Quotation and proforma only: the picked Valid until as picked, or null for the default (worked out from the date). */
  validUntil: string | null;
  droppedItems: number;
  customerDropped: boolean;
};

/**
 * The form the draft makes now. A customer or item that no longer exists is left
 * out and counted, so the notice can say so. Null when nothing is left to show.
 */
export function restoreNewInvoiceDraft(
  value: unknown,
  existing: { ledgerIds: ReadonlySet<string>; productIds: ReadonlySet<string> },
  kind: DraftKind = 'sales',
): RestoredNewInvoice | null {
  if (!isDraftLike(value)) return null;
  const customerDropped = value.ledgerId !== '' && !existing.ledgerIds.has(value.ledgerId);
  const kept = value.lines.filter((line) => existing.productIds.has(line.productId));
  const droppedItems = value.lines.length - kept.length;
  const ledgerId = customerDropped ? '' : value.ledgerId;
  const referenceNotes = kind === 'purchase' ? '' : value.referenceNotes;
  const supplierInvoiceNumber = kind === 'purchase' ? (value.supplierInvoiceNumber ?? '') : '';
  if (ledgerId === '' && kept.length === 0 && referenceNotes.trim() === '' && supplierInvoiceNumber.trim() === '') return null;
  const items = kept.length > 0
    ? kept.map((line, index) => ({
      ...createItem(index + 1, line.productId, line.unit_price),
      quantity: line.quantity,
      description: line.description ?? '',
      discount_type: line.discount_type === 'net' ? 'net' as const : 'percentage' as const,
      discount_value: line.discount_value ?? '',
      serials: Array.isArray(line.serials) ? line.serials : [],
      // Picked by the user before: a scan must not take the line over.
      autoFilled: false,
    }))
    : [createItem(1)];
  return {
    ledgerId,
    items,
    nextItemId: items.length + 1,
    referenceNotes,
    supplierInvoiceNumber,
    invoiceDate: value.invoiceDate,
    validUntil: isOfferKind(kind) && typeof value.validUntil === 'string' ? value.validUntil : null,
    droppedItems,
    customerDropped,
  };
}

/**
 * The Valid until a restored quotation or proforma shows: the one the owner picked, exactly
 * as picked (even if it is in the past now); otherwise the default worked out again from
 * the restored date, like the date itself.
 */
export function restoredValidUntil(restored: Pick<RestoredNewInvoice, 'validUntil' | 'invoiceDate'>, today: string): string {
  return restored.validUntil ?? defaultValidUntil(restored.invoiceDate ?? today);
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function clock(date: Date): string {
  const hours = date.getHours();
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${hours % 12 === 0 ? 12 : hours % 12}:${minutes} ${hours < 12 ? 'am' : 'pm'}`;
}

function dayNumber(date: Date): number {
  return Math.floor(new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime() / 86_400_000 + 0.5);
}

/** "today, 10:42 am", "yesterday, 6:10 pm", "9 Dec, 6:10 pm": the browser's local time. */
/**
 * Whether the "We kept your unfinished bill" notice stays up. It goes as soon as
 * anything in the form changes, the Bill type included: on a quotation or any
 * other type the kept sales bill doesn't apply, and the notice's "tap Create
 * invoice" would sit under a "Create quotation" button (#870, Naina's must).
 */
export function keptNoticeStays(noticeSnapshot: string, currentSnapshot: string, draftEligible: boolean): boolean {
  return draftEligible && noticeSnapshot === currentSnapshot;
}

export function keptDraftWhen(savedAt: number, now: number): string {
  const saved = new Date(savedAt);
  const apart = dayNumber(new Date(now)) - dayNumber(saved);
  const day = apart === 0 ? 'today' : apart === 1 ? 'yesterday' : `${saved.getDate()} ${MONTHS[saved.getMonth()]}`;
  return `${day}, ${clock(saved)}`;
}

/** The lines under the notice's body for what was left out. */
export function keptDraftDroppedLines(droppedItems: number, customerDropped: boolean): string[] {
  const lines: string[] = [];
  if (droppedItems === 1) lines.push("1 item was taken off: it's no longer in your Catalogue.");
  else if (droppedItems > 1) lines.push(`${droppedItems} items were taken off: they're no longer in your Catalogue.`);
  if (customerDropped) lines.push("The customer was taken off: they're no longer in your Ledgers.");
  return lines;
}
