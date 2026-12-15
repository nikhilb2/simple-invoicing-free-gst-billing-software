import type { CreditNoteDirection, Invoice } from '../types/api';

/**
 * The unfinished New credit note kept for the form (#870, step 5).
 *
 * Only what the user typed or picked is kept. The date is kept only when the user picked
 * one (the form follows the clock until then). Ticked serial numbers are never kept, since
 * a unit's state can change: only the fact that there were ticks is, so the notice can say
 * "Tick the serial numbers again." A serial line's quantity is the number of ticks, so it
 * comes back empty.
 */

/** The form key in `form_draft:<user>:<company>:<form>`. */
export const NEW_CREDIT_NOTE_DRAFT_FORM = 'credit-note:new';

export const CREDIT_NOTE_NOTICE_TITLE = 'We kept your unfinished credit note';
export const CREDIT_NOTE_SERIAL_LINE = 'Tick the serial numbers again.';

/** The form's real submit button, which the notice names. The button and the notice both read this. */
export function creditNoteSaveLabel(direction: CreditNoteDirection): string {
  return direction === 'inward' ? 'Save supplier credit note' : 'Create credit note';
}

export type CreditNoteDraft = {
  direction: CreditNoteDirection;
  /** The customer or supplier, as the form's id string ('' while nobody is picked). */
  ledgerId: string;
  invoiceIds: number[];
  noteType: 'return' | 'discount';
  /** What the user typed, by `<invoice id>:<line id>`. An untouched line is not here: it follows what is left. */
  quantities: Record<string, string>;
  discountAmounts: Record<string, string>;
  /** Only that serial numbers were ticked, never which. */
  hadSerialTicks: boolean;
  reason: string;
  supplierNoteNumber: string;
  supplierNoteDate: string;
  /** ISO date, only when the user picked one. */
  noteDate: string | null;
};

/** The parts of the form the draft is built from. */
export type CreditNoteDraftState = {
  direction: CreditNoteDirection;
  ledgerId: string;
  invoiceIds: number[];
  noteType: 'return' | 'discount';
  quantities: Record<string, string>;
  discountAmounts: Record<string, string>;
  serialTicks: Record<string, string[]>;
  /** The ticks were dropped (the dialog was closed) but the draft still has to say there were some. */
  ticksDropped: boolean;
  reason: string;
  supplierNoteNumber: string;
  supplierNoteDate: string;
  /** The form's date choice: null until the user picks one. */
  dateChoice: string | null;
};

export function hasSerialTicks(ticks: Record<string, string[]>): boolean {
  return Object.values(ticks).some((picked) => picked.length > 0);
}

/** How many serial numbers are ticked in all, so a tick alone counts as a change. */
export function serialTickCount(ticks: Record<string, string[]>): number {
  return Object.values(ticks).reduce((sum, picked) => sum + picked.length, 0);
}

function ofInvoices(values: Record<string, string>, invoiceIds: readonly number[]): Record<string, string> {
  const ids = new Set(invoiceIds.map(String));
  const entries = Object.entries(values)
    .filter(([key]) => ids.has(key.split(':')[0]))
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return Object.fromEntries(entries);
}

export function creditNoteDraftFrom(state: CreditNoteDraftState): CreditNoteDraft {
  const invoiceIds = [...state.invoiceIds].sort((a, b) => a - b);
  const inward = state.direction === 'inward';
  return {
    direction: state.direction,
    ledgerId: state.ledgerId,
    invoiceIds,
    noteType: state.noteType,
    quantities: ofInvoices(state.quantities, invoiceIds),
    discountAmounts: ofInvoices(state.discountAmounts, invoiceIds),
    hadSerialTicks: state.noteType === 'return' && invoiceIds.length > 0 && (hasSerialTicks(state.serialTicks) || state.ticksDropped),
    reason: state.reason,
    supplierNoteNumber: inward ? state.supplierNoteNumber : '',
    supplierNoteDate: inward ? state.supplierNoteDate : '',
    noteDate: state.dateChoice ? state.dateChoice : null,
  };
}

/**
 * Real input: a customer or supplier, a bill, a note or a supplier's number. The kind of
 * note, the direction and the date alone never count, so an untouched form keeps nothing.
 */
export function hasRealCreditNoteInput(draft: CreditNoteDraft): boolean {
  return draft.ledgerId !== '' || draft.invoiceIds.length > 0 || draft.reason.trim() !== '' || draft.supplierNoteNumber.trim() !== '';
}

/** Equal for two drafts exactly when the user has changed nothing between them. */
export function creditNoteDraftSnapshot(draft: CreditNoteDraft): string {
  return JSON.stringify(draft);
}

function isStringMap(value: unknown): value is Record<string, string> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
    && Object.values(value as Record<string, unknown>).every((entry) => typeof entry === 'string');
}

export function isCreditNoteDraft(value: unknown): value is CreditNoteDraft {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  const text = (field: unknown) => typeof field === 'string';
  return (v.direction === 'outward' || v.direction === 'inward')
    && text(v.ledgerId)
    && Array.isArray(v.invoiceIds) && v.invoiceIds.every((id) => typeof id === 'number' && Number.isFinite(id))
    && (v.noteType === 'return' || v.noteType === 'discount')
    && isStringMap(v.quantities)
    && isStringMap(v.discountAmounts)
    && typeof v.hadSerialTicks === 'boolean'
    && text(v.reason)
    && text(v.supplierNoteNumber)
    && text(v.supplierNoteDate)
    && (v.noteDate === null || text(v.noteDate));
}

/**
 * Whether the address names the draft's own customer and, when it names a bill, one of
 * the draft's bills. The form writes `?ledger=…&invoice=…` into the address by itself, so
 * a reload looks like a link: it must bring the draft back.
 */
export function linkMatchesCreditNoteDraft(draft: CreditNoteDraft, link: { ledgerId: string; invoiceId: string }): boolean {
  if (!link.ledgerId && !link.invoiceId) return false;
  if (link.ledgerId && draft.ledgerId !== link.ledgerId) return false;
  if (link.invoiceId && !draft.invoiceIds.includes(Number(link.invoiceId))) return false;
  return true;
}

export type CreditNoteOpenDecision =
  /** Put the kept draft in the form, with the notice. */
  | 'restore'
  /** The form on screen is the kept one (the dialog was closed and opened again): the notice, no change. */
  | 'notice-current'
  /** The address names another customer or bill: its form starts, no notice, the old draft stays. */
  | 'link-wins'
  | 'nothing';

/** What happens when the New credit note dialog opens and its lists have arrived. */
export function creditNoteOpenDecision(input: {
  link: { ledgerId: string; invoiceId: string };
  /** A readable, current kept draft, or null. */
  stored: CreditNoteDraft | null;
  /** The form already holds something the user typed or picked. */
  formHasInput: boolean;
  /** That something came from a link and nothing has been changed since. */
  formIsUntouchedLink: boolean;
}): CreditNoteOpenDecision {
  const { link, stored } = input;
  if (link.ledgerId || link.invoiceId) {
    return stored && linkMatchesCreditNoteDraft(stored, link) ? 'restore' : 'link-wins';
  }
  if (input.formHasInput && !input.formIsUntouchedLink) return 'notice-current';
  return stored ? 'restore' : 'nothing';
}

export type RestoredCreditNote = {
  direction: CreditNoteDirection;
  ledgerId: string;
  invoiceIds: number[];
  noteType: 'return' | 'discount';
  quantities: Record<string, string>;
  discountAmounts: Record<string, string>;
  hadSerialTicks: boolean;
  reason: string;
  supplierNoteNumber: string;
  supplierNoteDate: string;
  noteDate: string | null;
  /** Bills left out because they were cancelled since. */
  droppedInvoices: number;
  customerDropped: boolean;
};

type BillRef = Pick<Invoice, 'id' | 'ledger_id' | 'voucher_type' | 'status'>;

/**
 * The form the draft makes now. A customer who no longer exists, or a bill that was
 * cancelled since, is left out and counted so the notice can say so. A quantity above
 * what is left to return stays as typed: the form's own line error shows. Null when
 * nothing is left to show.
 */
export function restoreCreditNoteDraft(
  value: unknown,
  existing: { ledgerIds: ReadonlySet<string>; invoices: readonly BillRef[] },
): RestoredCreditNote | null {
  if (!isCreditNoteDraft(value)) return null;
  const customerDropped = value.ledgerId !== '' && !existing.ledgerIds.has(value.ledgerId);
  const ledgerId = customerDropped ? '' : value.ledgerId;
  const voucherType = value.direction === 'inward' ? 'purchase' : 'sales';
  const live = new Set(
    existing.invoices
      .filter((bill) => bill.status === 'active' && bill.voucher_type === voucherType && String(bill.ledger_id) === ledgerId)
      .map((bill) => bill.id),
  );
  const invoiceIds = customerDropped ? [] : value.invoiceIds.filter((id) => live.has(id));
  const droppedInvoices = customerDropped ? 0 : value.invoiceIds.length - invoiceIds.length;
  const restored: RestoredCreditNote = {
    direction: value.direction,
    ledgerId,
    invoiceIds,
    noteType: value.noteType,
    quantities: ofInvoices(value.quantities, invoiceIds),
    discountAmounts: ofInvoices(value.discountAmounts, invoiceIds),
    hadSerialTicks: value.noteType === 'return' && value.hadSerialTicks && invoiceIds.length > 0,
    reason: value.reason,
    supplierNoteNumber: value.direction === 'inward' ? value.supplierNoteNumber : '',
    supplierNoteDate: value.direction === 'inward' ? value.supplierNoteDate : '',
    noteDate: value.noteDate || null,
    droppedInvoices,
    customerDropped,
  };
  const asDraft = creditNoteDraftFrom({ ...restored, serialTicks: {}, ticksDropped: false, dateChoice: restored.noteDate });
  return hasRealCreditNoteInput(asDraft) ? restored : null;
}

/** "1 invoice was taken off: it was cancelled." Nothing when none was. */
export function creditNoteDroppedLines(droppedInvoices: number): string[] {
  if (droppedInvoices === 1) return ['1 invoice was taken off: it was cancelled.'];
  if (droppedInvoices > 1) return [`${droppedInvoices} invoices were taken off: they were cancelled.`];
  return [];
}

/** The lines under the notice's body, after the customer line the shared notice adds itself. */
export function creditNoteNoticeLines(kept: { droppedInvoices: number; hadSerialTicks: boolean }): string[] {
  return [...creditNoteDroppedLines(kept.droppedInvoices), ...(kept.hadSerialTicks ? [CREDIT_NOTE_SERIAL_LINE] : [])];
}
