import type { CreditNoteDirection, Invoice, InvoiceItem } from '../types/api';
import { isFullyReturned, leftToReturn } from './creditNoteReturns';

/**
 * The unfinished New credit note kept for the form (#870, step 5).
 *
 * Only what the user typed or picked is kept. The date is kept only when the user picked
 * one (the form follows the clock until then). Ticked serial numbers are never kept, since
 * a unit's state can change: only the fact that there were ticks is, so the notice can say
 * "Tick the serial numbers again." A serial line's quantity is the number of ticks, so it
 * comes back empty.
 *
 * Typed amounts are kept by line id, and editing a bill gives every line a new id. So each
 * bill's line ids are kept too: a bill whose ids changed is left out and the notice says so.
 * Putting it back would start every line at all that is left, so "return 2 of 10" would
 * come back as 10.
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
  /** The line ids each bill had, by bill id, to notice an edit. The first drafts had none: their bills are left out. */
  invoiceLines?: Record<string, number[]>;
  noteType: 'return' | 'discount';
  /** What the user typed, by `<invoice id>:<line id>`. An untouched line is not here: it follows what is left. */
  quantities: Record<string, string>;
  discountAmounts: Record<string, string>;
  /** Only that serial numbers were ticked, never which. */
  hadSerialTicks: boolean;
  reason: string;
  supplierNoteNumber: string;
  supplierNoteDate: string;
  /** ISO date, only when the user picked one other than today's. */
  noteDate: string | null;
};

/** What the draft reads of a bill in the form's list. */
export type CreditNoteDraftBill = Pick<Invoice, 'id' | 'ledger_id' | 'voucher_type' | 'status'> & {
  items: Pick<InvoiceItem, 'id' | 'quantity' | 'returned_quantity' | 'serial_numbers'>[];
};

/** The parts of the form the draft is built from. */
export type CreditNoteDraftState = {
  direction: CreditNoteDirection;
  ledgerId: string;
  invoiceIds: number[];
  /** The form's list of bills, for the line ids of the ones picked. */
  invoices: readonly CreditNoteDraftBill[];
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
  today: string;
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

/** The ids of a bill's lines, sorted. Editing a bill gives every line a new id. */
export function lineIds(bill: { items: readonly { id: number }[] }): number[] {
  return bill.items.map((item) => item.id).sort((a, b) => a - b);
}

/**
 * Whether a bill was edited since it was picked: it moved to another customer, or its line
 * ids are not the ones it had then. The one rule for a kept draft and for the form in memory.
 * Lines are never matched by product or position, since a bill can hold the same product twice.
 */
export function billWasEdited(
  bill: { ledger_id: number | null; items: readonly { id: number }[] },
  ledgerId: string,
  knownLineIds: readonly number[] | undefined,
): boolean {
  /* Only an edit moves a bill to another customer. */
  if (String(bill.ledger_id) !== ledgerId) return true;
  return lineIds(bill).join() !== knownLineIds?.join();
}

export function creditNoteDraftFrom(state: CreditNoteDraftState): CreditNoteDraft {
  const invoiceIds = [...state.invoiceIds].sort((a, b) => a - b);
  const inward = state.direction === 'inward';
  return {
    direction: state.direction,
    ledgerId: state.ledgerId,
    invoiceIds,
    invoiceLines: Object.fromEntries(
      state.invoices.filter((bill) => invoiceIds.includes(bill.id)).map((bill) => [String(bill.id), lineIds(bill)]),
    ),
    noteType: state.noteType,
    quantities: ofInvoices(state.quantities, invoiceIds),
    discountAmounts: ofInvoices(state.discountAmounts, invoiceIds),
    hadSerialTicks: state.noteType === 'return' && invoiceIds.length > 0 && (hasSerialTicks(state.serialTicks) || state.ticksDropped),
    reason: state.reason,
    supplierNoteNumber: inward ? state.supplierNoteNumber : '',
    supplierNoteDate: inward ? state.supplierNoteDate : '',
    noteDate: state.dateChoice && state.dateChoice !== state.today ? state.dateChoice : null,
  };
}

/**
 * Real input: a customer or supplier, a bill, a note or a supplier's number. The kind of
 * note, the direction and the date alone never count, so an untouched form keeps nothing.
 */
export function hasRealCreditNoteInput(draft: Pick<CreditNoteDraft, 'ledgerId' | 'invoiceIds' | 'reason' | 'supplierNoteNumber'>): boolean {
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

function isIdList(value: unknown): value is number[] {
  return Array.isArray(value) && value.every((id) => typeof id === 'number' && Number.isFinite(id));
}

function isLineMap(value: unknown): value is Record<string, number[]> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
    && Object.values(value as Record<string, unknown>).every(isIdList);
}

export function isCreditNoteDraft(value: unknown): value is CreditNoteDraft {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  const text = (field: unknown) => typeof field === 'string';
  return (v.direction === 'outward' || v.direction === 'inward')
    && text(v.ledgerId)
    && isIdList(v.invoiceIds)
    && (v.invoiceLines === undefined || isLineMap(v.invoiceLines))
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

/**
 * Whether the dialog can be settled. Who is signed in can arrive after the lists: deciding
 * before that would find no draft, and the next edit would write over the kept one. When the
 * sign-in check is over and named nobody (it failed), nothing can be kept and the form just shows.
 */
export function creditNoteDraftReadiness(input: {
  listsReady: boolean;
  draftKey: string | null;
  profileLoaded: boolean;
}): 'wait' | 'ready' | 'cannot-keep' {
  if (!input.listsReady) return 'wait';
  if (input.draftKey !== null) return 'ready';
  return input.profileLoaded ? 'cannot-keep' : 'wait';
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
  /** Bills left out because they were edited since, so the typed amounts no longer belong to a line. */
  editedInvoices: number;
  /** Bills left out of a goods return because nothing on them is left to return. */
  returnedInvoices: number;
  customerDropped: boolean;
};

/** Why a kept bill can't come back, or null when it can. */
function takenOffReason(draft: CreditNoteDraft, bill: CreditNoteDraftBill | undefined): 'cancelled' | 'edited' | 'returned' | null {
  const voucherType = draft.direction === 'inward' ? 'purchase' : 'sales';
  if (!bill || bill.status !== 'active' || bill.voucher_type !== voucherType) return 'cancelled';
  if (billWasEdited(bill, draft.ledgerId, draft.invoiceLines?.[String(bill.id)])) return 'edited';
  if (draft.noteType === 'return' && isFullyReturned(bill)) return 'returned';
  return null;
}

/**
 * The form the draft makes now. A customer who no longer exists, or a bill that was
 * cancelled, edited or returned in full since, is left out and counted so the notice can
 * say so. With no customer there are no bills, and nothing to say about them. A quantity above
 * what is left to return stays as typed: the form's own line error shows. Null when
 * nothing is left to show.
 */
export function restoreCreditNoteDraft(
  value: unknown,
  existing: { ledgerIds: ReadonlySet<string>; invoices: readonly CreditNoteDraftBill[] },
): RestoredCreditNote | null {
  if (!isCreditNoteDraft(value)) return null;
  const customerDropped = value.ledgerId !== '' && !existing.ledgerIds.has(value.ledgerId);
  const ledgerId = customerDropped ? '' : value.ledgerId;
  const billById = new Map(existing.invoices.map((bill) => [bill.id, bill]));
  const kept: CreditNoteDraftBill[] = [];
  const takenOff = { cancelled: 0, edited: 0, returned: 0 };
  for (const id of ledgerId === '' ? [] : value.invoiceIds) {
    const bill = billById.get(id);
    const reason = takenOffReason(value, bill);
    if (reason) takenOff[reason] += 1;
    else if (bill) kept.push(bill);
  }
  const invoiceIds = kept.map((bill) => bill.id);
  /* Only a line that has serial numbers, with some left to return, can be ticked again. */
  const canTick = kept.some((bill) => bill.items.some((item) => (item.serial_numbers?.length ?? 0) > 0 && leftToReturn(item) > 0));
  /* A line with nothing left shows no box, so an amount kept for it could not be corrected. */
  const lineKeysLeft = new Set(kept.flatMap((bill) => bill.items.filter((item) => leftToReturn(item) > 0).map((item) => `${bill.id}:${item.id}`)));
  const restored: RestoredCreditNote = {
    direction: value.direction,
    ledgerId,
    invoiceIds,
    noteType: value.noteType,
    quantities: Object.fromEntries(Object.entries(value.quantities).filter(([key]) => lineKeysLeft.has(key))),
    discountAmounts: ofInvoices(value.discountAmounts, invoiceIds),
    hadSerialTicks: value.noteType === 'return' && value.hadSerialTicks && canTick,
    reason: value.reason,
    supplierNoteNumber: value.direction === 'inward' ? value.supplierNoteNumber : '',
    supplierNoteDate: value.direction === 'inward' ? value.supplierNoteDate : '',
    noteDate: value.noteDate || null,
    droppedInvoices: takenOff.cancelled,
    editedInvoices: takenOff.edited,
    returnedInvoices: takenOff.returned,
    customerDropped,
  };
  return hasRealCreditNoteInput(restored) ? restored : null;
}

type TakenOffCounts = Pick<RestoredCreditNote, 'droppedInvoices' | 'editedInvoices' | 'returnedInvoices'>;

function takenOffLine(count: number, one: string, many: string): string[] {
  if (count === 0) return [];
  return [count === 1 ? `1 invoice was taken off: ${one}.` : `${count} invoices were taken off: ${many}.`];
}

/** "1 invoice was taken off: it was cancelled.", one line for each reason that applies. */
export function creditNoteTakenOffLines(kept: TakenOffCounts): string[] {
  return [
    ...takenOffLine(kept.droppedInvoices, 'it was cancelled', 'they were cancelled'),
    ...takenOffLine(kept.editedInvoices, 'it was edited after you picked it', 'they were edited after you picked them'),
    ...takenOffLine(kept.returnedInvoices, 'it was already returned in full', 'they were already returned in full'),
  ];
}

/** The lines under the notice's body, after the customer line the shared notice adds itself. */
export function creditNoteNoticeLines(kept: TakenOffCounts & { hadSerialTicks: boolean }): string[] {
  return [...creditNoteTakenOffLines(kept), ...(kept.hadSerialTicks ? [CREDIT_NOTE_SERIAL_LINE] : [])];
}
