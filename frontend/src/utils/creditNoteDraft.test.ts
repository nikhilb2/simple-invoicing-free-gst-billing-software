import fs from 'node:fs';
import path from 'node:path';
import { renderToString } from 'react-dom/server';
import { createElement } from 'react';
import { describe, expect, it } from 'vitest';
import KeptDraftNotice from '../components/KeptDraftNotice';
import {
  CREDIT_NOTE_NOTICE_TITLE,
  CREDIT_NOTE_SERIAL_LINE,
  NEW_CREDIT_NOTE_DRAFT_FORM,
  creditNoteDraftFrom,
  creditNoteDraftReadiness,
  creditNoteDraftSnapshot,
  creditNoteNoticeLines,
  creditNoteOpenDecision,
  creditNoteSaveLabel,
  hasRealCreditNoteInput,
  isCreditNoteDraft,
  linkMatchesCreditNoteDraft,
  restoreCreditNoteDraft,
  type CreditNoteDraft,
  type CreditNoteDraftBill,
  type CreditNoteDraftState,
} from './creditNoteDraft';
import { clearAllFormDrafts, clearFormDraft, FORM_DRAFT_MAX_AGE_MS, formDraftKey, readFormDraft, writeFormDraft, type ListableStorage } from './formDraft';
import { returnLineQuantity } from './creditNoteSerials';
import { withLeftDefaults } from './creditNoteReturns';

function fakeStorage(): ListableStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => { data.set(key, value); },
    removeItem: (key) => { data.delete(key); },
    get length() { return data.size; },
    key: (index) => Array.from(data.keys())[index] ?? null,
  };
}

const line = (id: number, over: Partial<CreditNoteDraftBill['items'][number]> = {}) => ({ id, quantity: 4, returned_quantity: 0, ...over });
const bill = (
  id: number, ledger_id: number, voucher_type: 'sales' | 'purchase' = 'sales', status: 'active' | 'cancelled' = 'active', items = [line(1), line(2)],
): CreditNoteDraftBill => ({ id, ledger_id, voucher_type, status, items });
const bills = [bill(5, 4), bill(6, 4), bill(7, 4, 'sales', 'cancelled'), bill(8, 4, 'purchase')];
const existing = { ledgerIds: new Set(['4']), invoices: bills };
/** The same list with one bill as it is now. */
const withBill = (changed: CreditNoteDraftBill) => ({ ...existing, invoices: bills.map((entry) => (entry.id === changed.id ? changed : entry)) });

const blank: CreditNoteDraftState = {
  direction: 'outward', ledgerId: '', invoiceIds: [], invoices: bills, noteType: 'return', quantities: {}, discountAmounts: {},
  serialTicks: {}, ticksDropped: false, reason: '', supplierNoteNumber: '', supplierNoteDate: '', dateChoice: null, today: '2026-12-16',
};
const draftOf = (over: Partial<CreditNoteDraftState> = {}): CreditNoteDraft => creditNoteDraftFrom({ ...blank, ...over });

describe('what is kept', () => {
  it('uses its own key, one per user and company', () => {
    expect(NEW_CREDIT_NOTE_DRAFT_FORM).toBe('credit-note:new');
    expect(formDraftKey(7, 3, NEW_CREDIT_NOTE_DRAFT_FORM)).toBe('form_draft:7:3:credit-note:new');
    expect(formDraftKey(8, 3, NEW_CREDIT_NOTE_DRAFT_FORM)).not.toBe(formDraftKey(7, 3, NEW_CREDIT_NOTE_DRAFT_FORM));
    expect(formDraftKey(7, 4, NEW_CREDIT_NOTE_DRAFT_FORM)).not.toBe(formDraftKey(7, 3, NEW_CREDIT_NOTE_DRAFT_FORM));
  });

  it('keeps the kind of note, customer, bills, typed quantities, discounts, reason, supplier number and date', () => {
    const draft = draftOf({
      direction: 'inward', ledgerId: '4', invoiceIds: [6, 5], noteType: 'discount',
      quantities: { '6:2': '1', '5:1': '2' }, discountAmounts: { '5:1': '40.50' }, reason: 'Damaged',
      supplierNoteNumber: 'SCN-9', supplierNoteDate: '2026-12-01', dateChoice: '2026-12-10',
    });
    expect(draft).toMatchObject({
      direction: 'inward', ledgerId: '4', invoiceIds: [5, 6], noteType: 'discount', reason: 'Damaged',
      supplierNoteNumber: 'SCN-9', supplierNoteDate: '2026-12-01', noteDate: '2026-12-10',
    });
    expect(draft.discountAmounts).toEqual({ '5:1': '40.50' });
    expect(Object.keys(draft.quantities)).toEqual(['5:1', '6:2']);
  });

  it('keeps our note date only when the user picked one', () => {
    expect(draftOf({ ledgerId: '4' }).noteDate).toBeNull();
    expect(draftOf({ ledgerId: '4', dateChoice: '' }).noteDate).toBeNull();
    expect(draftOf({ ledgerId: '4', dateChoice: '2026-11-30' }).noteDate).toBe('2026-11-30');
  });

  it('does not keep today as a picked date, so the form follows the clock when it comes back tomorrow', () => {
    expect(draftOf({ ledgerId: '4', dateChoice: '2026-12-16' }).noteDate).toBeNull();
    expect(draftOf({ ledgerId: '4', dateChoice: '2026-12-16', today: '2026-12-17' }).noteDate).toBe('2026-12-16');
  });

  it('keeps the line ids of the picked bills only, in one order', () => {
    const draft = draftOf({ ledgerId: '4', invoiceIds: [6, 5], invoices: [bill(5, 4, 'sales', 'active', [line(12), line(11)]), bill(6, 4), bill(9, 4)] });
    expect(draft.invoiceLines).toEqual({ 5: [11, 12], 6: [1, 2] });
  });

  it('leaves the supplier number and date out of a customer note', () => {
    const draft = draftOf({ ledgerId: '4', supplierNoteNumber: 'X', supplierNoteDate: '2026-12-01' });
    expect(draft.supplierNoteNumber).toBe('');
    expect(draft.supplierNoteDate).toBe('');
  });

  it('keeps the typed amount of a bill that is still ticked only', () => {
    expect(draftOf({ ledgerId: '4', invoiceIds: [5], quantities: { '5:1': '2', '6:1': '9' } }).quantities).toEqual({ '5:1': '2' });
  });

  it('keeps only that there were serial numbers ticked, never which', () => {
    const draft = draftOf({ ledgerId: '4', invoiceIds: [5], serialTicks: { '5:1': ['SN-SECRET-1', 'SN-SECRET-2'] } });
    expect(draft.hadSerialTicks).toBe(true);
    expect(JSON.stringify(draft)).not.toContain('SN-SECRET');
    expect(draftOf({ ledgerId: '4', invoiceIds: [5], serialTicks: { '5:1': [] } }).hadSerialTicks).toBe(false);
    expect(draftOf({ ledgerId: '4', invoiceIds: [5], serialTicks: {} }).hadSerialTicks).toBe(false);
  });

  it('remembers ticks that closing the dialog dropped, but not for a discount or with no bill', () => {
    expect(draftOf({ ledgerId: '4', invoiceIds: [5], ticksDropped: true }).hadSerialTicks).toBe(true);
    expect(draftOf({ ledgerId: '4', invoiceIds: [5], ticksDropped: true, noteType: 'discount' }).hadSerialTicks).toBe(false);
    expect(draftOf({ ledgerId: '4', invoiceIds: [], ticksDropped: true }).hadSerialTicks).toBe(false);
  });
});

describe('what counts as real input', () => {
  it('an untouched form does not', () => {
    expect(hasRealCreditNoteInput(draftOf())).toBe(false);
  });
  it('the kind, direction and date alone do not', () => {
    expect(hasRealCreditNoteInput(draftOf({ noteType: 'discount', direction: 'inward', dateChoice: '2026-11-01' }))).toBe(false);
  });
  it('a customer, a bill, a note or a supplier number do', () => {
    expect(hasRealCreditNoteInput(draftOf({ ledgerId: '4' }))).toBe(true);
    expect(hasRealCreditNoteInput(draftOf({ invoiceIds: [5] }))).toBe(true);
    expect(hasRealCreditNoteInput(draftOf({ reason: 'x' }))).toBe(true);
    expect(hasRealCreditNoteInput(draftOf({ direction: 'inward', supplierNoteNumber: 'S1' }))).toBe(true);
  });
  it('spaces alone do not', () => {
    expect(hasRealCreditNoteInput(draftOf({ reason: '   ' }))).toBe(false);
  });
  it('the snapshot is equal exactly when nothing changed, whatever order things were typed in', () => {
    const a = draftOf({ ledgerId: '4', invoiceIds: [5, 6], quantities: { '5:1': '2', '6:1': '1' } });
    const b = draftOf({ ledgerId: '4', invoiceIds: [6, 5], quantities: { '6:1': '1', '5:1': '2' } });
    expect(creditNoteDraftSnapshot(a)).toBe(creditNoteDraftSnapshot(b));
    expect(creditNoteDraftSnapshot(a)).not.toBe(creditNoteDraftSnapshot(draftOf({ ledgerId: '4', invoiceIds: [5, 6], quantities: { '5:1': '3', '6:1': '1' } })));
  });
});

describe('restoring (acceptance 1: a quantity of 2 comes back as 2)', () => {
  it('brings back the typed quantity 2 for the line whose left-to-return default is 4', () => {
    const kept = draftOf({ ledgerId: '4', invoiceIds: [5], quantities: { '5:1': '2' } });
    const restored = restoreCreditNoteDraft(JSON.parse(JSON.stringify(kept)), existing);
    expect(restored?.quantities).toEqual({ '5:1': '2' });
    expect(restored).toMatchObject({ ledgerId: '4', invoiceIds: [5], droppedInvoices: 0, customerDropped: false });
    // The form fills in what is left when a bill is chosen; a kept value is never overwritten, even an emptied one.
    const formLine = { quantityKey: '5:1', serialLine: false, item: { quantity: 4, returned_quantity: 0 } };
    expect(withLeftDefaults(restored!.quantities, [formLine])['5:1']).toBe('2');
    expect(withLeftDefaults({ '5:1': '' }, [formLine])['5:1']).toBe('');
    expect(withLeftDefaults({}, [formLine])['5:1']).toBe('4');
  });

  it('keeps a discount amount, the reason and the supplier note of a supplier note', () => {
    const kept = draftOf({
      direction: 'inward', ledgerId: '4', invoiceIds: [8], noteType: 'discount', discountAmounts: { '8:1': '12.5' },
      reason: 'Late', supplierNoteNumber: 'S-1', supplierNoteDate: '2026-12-02', dateChoice: '2026-12-05',
    });
    expect(restoreCreditNoteDraft(kept, existing)).toMatchObject({
      direction: 'inward', invoiceIds: [8], noteType: 'discount', discountAmounts: { '8:1': '12.5' },
      reason: 'Late', supplierNoteNumber: 'S-1', supplierNoteDate: '2026-12-02', noteDate: '2026-12-05',
    });
  });

  it('leaves out a bill that was cancelled since, counts it, and says so', () => {
    const kept = draftOf({ ledgerId: '4', invoiceIds: [5, 7], quantities: { '5:1': '1', '7:1': '3' } });
    const restored = restoreCreditNoteDraft(kept, existing)!;
    expect(restored.invoiceIds).toEqual([5]);
    expect(restored.quantities).toEqual({ '5:1': '1' });
    expect(restored.droppedInvoices).toBe(1);
    expect(creditNoteNoticeLines(restored)).toEqual(['1 invoice was taken off: it was cancelled.']);
  });

  it('says it with the plural for two or more', () => {
    const restored = restoreCreditNoteDraft(draftOf({ ledgerId: '4', invoiceIds: [5, 7, 99] }), existing)!;
    expect(restored.droppedInvoices).toBe(2);
    expect(creditNoteNoticeLines(restored)).toEqual(['2 invoices were taken off: they were cancelled.']);
  });

  it('a bill of the other direction is not this note\'s bill', () => {
    expect(restoreCreditNoteDraft(draftOf({ ledgerId: '4', invoiceIds: [5, 8] }), existing)!.invoiceIds).toEqual([5]);
  });

  it('leaves out a customer that is gone, with their bills, and says so', () => {
    const restored = restoreCreditNoteDraft(draftOf({ ledgerId: '9', invoiceIds: [5], reason: 'Torn' }), existing)!;
    expect(restored).toMatchObject({ ledgerId: '', invoiceIds: [], customerDropped: true, droppedInvoices: 0, reason: 'Torn' });
  });

  it('gives nothing when nothing is left', () => {
    expect(restoreCreditNoteDraft(draftOf({ ledgerId: '9', invoiceIds: [5] }), existing)).toBeNull();
  });

  it('lets a quantity above what is left stay as typed: no clamping on the way back', () => {
    expect(restoreCreditNoteDraft(draftOf({ ledgerId: '4', invoiceIds: [5], quantities: { '5:1': '99' } }), existing)!.quantities).toEqual({ '5:1': '99' });
  });

  it('rejects text that is not a draft', () => {
    expect(isCreditNoteDraft(null)).toBe(false);
    expect(isCreditNoteDraft({ ledgerId: 4 })).toBe(false);
    expect(isCreditNoteDraft({ ...draftOf({ ledgerId: '4' }), direction: 'sideways' })).toBe(false);
    expect(restoreCreditNoteDraft('nope', existing)).toBeNull();
  });
});

/** What the page puts in the quantity boxes after a restore: an untouched line starts at all that is left. */
function shownQuantities(restored: { invoiceIds: number[]; quantities: Record<string, string> }, invoices: readonly CreditNoteDraftBill[]) {
  return withLeftDefaults(restored.quantities, invoices
    .filter((entry) => restored.invoiceIds.includes(entry.id))
    .flatMap((entry) => entry.items.map((item) => ({ quantityKey: `${entry.id}:${item.id}`, serialLine: false, item }))));
}

describe('a kept bill that was edited since (its lines have new ids)', () => {
  const tenSold = bill(5, 4, 'sales', 'active', [line(1, { quantity: 10 })]);
  const edited = bill(5, 4, 'sales', 'active', [line(31, { quantity: 10 })]);
  const editedLine = '1 invoice was taken off: it was edited after you picked it.';
  const kept = draftOf({ ledgerId: '4', invoiceIds: [5], invoices: [tenSold], quantities: { '5:1': '2' }, reason: 'Torn' });

  it('"return 2 of 10" never comes back as 10: the bill is left out and the notice says so', () => {
    expect(shownQuantities(restoreCreditNoteDraft(kept, withBill(tenSold))!, [tenSold])).toEqual({ '5:1': '2' });
    const restored = restoreCreditNoteDraft(kept, withBill(edited))!;
    expect(shownQuantities(restored, [edited])).toEqual({});
    expect(restored).toMatchObject({ ledgerId: '4', invoiceIds: [], editedInvoices: 1, droppedInvoices: 0, reason: 'Torn' });
    expect(creditNoteNoticeLines(restored)).toEqual([editedLine]);
  });

  it('a discount note does not lose the amounts without saying so', () => {
    const discount = draftOf({ ledgerId: '4', invoiceIds: [5, 6], noteType: 'discount', discountAmounts: { '5:1': '40', '6:1': '15' } });
    const restored = restoreCreditNoteDraft(discount, withBill(edited))!;
    expect(restored).toMatchObject({ invoiceIds: [6], discountAmounts: { '6:1': '15' } });
    expect(creditNoteNoticeLines(restored)).toEqual([editedLine]);
  });

  it('a line added or taken away counts as an edit', () => {
    const two = draftOf({ ledgerId: '4', invoiceIds: [5], quantities: { '5:1': '2' } });
    const withLines = (...ids: number[]) => restoreCreditNoteDraft(two, withBill(bill(5, 4, 'sales', 'active', ids.map((id) => line(id)))))!;
    expect(withLines(1, 2, 3).editedInvoices).toBe(1);
    expect(withLines(1).editedInvoices).toBe(1);
    expect(withLines(2, 1)).toMatchObject({ editedInvoices: 0, invoiceIds: [5] });
  });

  it('a bill nobody typed an amount on is left out too', () => {
    const untouched = draftOf({ ledgerId: '4', invoiceIds: [5], invoices: [tenSold] });
    expect(restoreCreditNoteDraft(untouched, withBill(edited))).toMatchObject({ invoiceIds: [], editedInvoices: 1 });
  });

  it('a bill moved to another customer was edited, not cancelled', () => {
    const restored = restoreCreditNoteDraft(kept, withBill({ ...edited, ledger_id: 9 }))!;
    expect(creditNoteNoticeLines(restored)).toEqual([editedLine]);
  });

  it('asks for the serial numbers again only when a bill that has some came back', () => {
    const serialBill = (id: number, lineId: number) => bill(id, 4, 'sales', 'active', [line(lineId, { serial_numbers: ['A1', 'A2'] })]);
    const ticked = draftOf({ ledgerId: '4', invoiceIds: [5, 6], invoices: [serialBill(5, 1), bill(6, 4)], serialTicks: { '5:1': ['A1'] } });
    expect(creditNoteNoticeLines(restoreCreditNoteDraft(ticked, withBill(serialBill(5, 1)))!)).toEqual([CREDIT_NOTE_SERIAL_LINE]);
    expect(creditNoteNoticeLines(restoreCreditNoteDraft(ticked, withBill(serialBill(5, 31)))!)).toEqual([editedLine]);
  });

  it('says it with the plural for two or more, after the cancelled line', () => {
    const three = draftOf({ ledgerId: '4', invoiceIds: [5, 6, 7] });
    const now = { ...existing, invoices: [edited, bill(6, 4, 'sales', 'active', [line(32)])] };
    expect(creditNoteNoticeLines(restoreCreditNoteDraft(three, now)!)).toEqual([
      '1 invoice was taken off: it was cancelled.',
      '2 invoices were taken off: they were edited after you picked them.',
    ]);
  });

  it('a draft saved before the line ids were kept comes back without its bills, never as a full return', () => {
    const old: Partial<CreditNoteDraft> = { ...kept };
    delete old.invoiceLines;
    const restored = restoreCreditNoteDraft(old, withBill(edited))!;
    expect(restored).toMatchObject({ ledgerId: '4', reason: 'Torn', invoiceIds: [], quantities: {}, editedInvoices: 1 });
    expect(shownQuantities(restored, [edited])).toEqual({});
    // A reload has the bill in the address: the draft must still be the one that opens, not the link's full return.
    expect(isCreditNoteDraft(old) && creditNoteOpenDecision({
      link: { ledgerId: '4', invoiceId: '5' }, stored: old, formHasInput: true, formIsUntouchedLink: true,
    })).toBe('restore');
  });

  it('a kept bill with no line ids of its own is left out, and broken line ids are not a draft', () => {
    expect(restoreCreditNoteDraft({ ...kept, invoiceLines: {} }, withBill(tenSold))).toMatchObject({ invoiceIds: [], editedInvoices: 1 });
    expect(isCreditNoteDraft({ ...kept, invoiceLines: { 5: 'x' } })).toBe(false);
  });

  it('with the customer typed over and nobody picked, the bills go without a false reason', () => {
    const restored = restoreCreditNoteDraft(draftOf({ ledgerId: '', invoiceIds: [5], reason: 'Torn' }), existing)!;
    expect(restored.invoiceIds).toEqual([]);
    expect(creditNoteNoticeLines(restored)).toEqual([]);
  });
});

describe('a kept bill that was returned since', () => {
  const allBack = bill(5, 4, 'sales', 'active', [line(1, { returned_quantity: 4 }), line(2, { returned_quantity: 4 })]);
  const kept = draftOf({ ledgerId: '4', invoiceIds: [5], quantities: { '5:1': '2', '5:2': '1' } });

  it('in full: it is left out and the notice says so', () => {
    const restored = restoreCreditNoteDraft(kept, withBill(allBack))!;
    expect(restored).toMatchObject({ invoiceIds: [], quantities: {}, returnedInvoices: 1 });
    expect(creditNoteNoticeLines(restored)).toEqual(['1 invoice was taken off: it was already returned in full.']);
    const two = restoreCreditNoteDraft(draftOf({ ledgerId: '4', invoiceIds: [5, 6] }), { ...existing, invoices: [allBack, { ...allBack, id: 6 }] })!;
    expect(creditNoteNoticeLines(two)).toEqual(['2 invoices were taken off: they were already returned in full.']);
  });

  it('a discount can still be given on it', () => {
    const discount = draftOf({ ledgerId: '4', invoiceIds: [5], noteType: 'discount', discountAmounts: { '5:1': '40' } });
    expect(restoreCreditNoteDraft(discount, withBill(allBack))).toMatchObject({ invoiceIds: [5], discountAmounts: { '5:1': '40' }, returnedInvoices: 0 });
  });

  it('in part: the bill stays, and the amount on a line with nothing left goes, as that line has no box to correct it in', () => {
    const partly = bill(5, 4, 'sales', 'active', [line(1, { returned_quantity: 4 }), line(2, { returned_quantity: 3.5 })]);
    expect(restoreCreditNoteDraft(kept, withBill(partly))).toMatchObject({ invoiceIds: [5], quantities: { '5:2': '1' }, returnedInvoices: 0 });
  });
});

describe('serial lines (acceptance 5)', () => {
  const serialLine = { quantityKey: '5:1', serialLine: true, invoiceId: 5, invoiceItemId: 1 };
  const serialExisting = withBill(bill(5, 4, 'sales', 'active', [line(1, { serial_numbers: ['A1', 'A2', 'A3', 'A4'] }), line(2)]));
  const restored = restoreCreditNoteDraft(draftOf({ ledgerId: '4', invoiceIds: [5], serialTicks: { '5:1': ['A1', 'A2'] } }), serialExisting)!;

  it('brings the bill back with nothing ticked and an empty quantity', () => {
    expect(restored.invoiceIds).toEqual([5]);
    expect(returnLineQuantity(serialLine, restored.quantities, {})).toBe('');
    expect(withLeftDefaults(restored.quantities, [{ ...serialLine, item: { quantity: 4, returned_quantity: 0 } }])['5:1']).toBeUndefined();
  });

  it('has the serial line in the notice only when the draft had ticks', () => {
    expect(creditNoteNoticeLines(restored)).toEqual([CREDIT_NOTE_SERIAL_LINE]);
    expect(CREDIT_NOTE_SERIAL_LINE).toBe('Tick the serial numbers again.');
    const without = restoreCreditNoteDraft(draftOf({ ledgerId: '4', invoiceIds: [5] }), serialExisting)!;
    expect(creditNoteNoticeLines(without)).toEqual([]);
  });

  it('puts the cancelled-bill line before the serial line', () => {
    const both = restoreCreditNoteDraft(draftOf({ ledgerId: '4', invoiceIds: [5, 7], serialTicks: { '5:1': ['A1'] } }), serialExisting)!;
    expect(creditNoteNoticeLines(both)).toEqual(['1 invoice was taken off: it was cancelled.', CREDIT_NOTE_SERIAL_LINE]);
  });

  it('drops the serial line when the bill that had the ticks is gone, or the note became a discount', () => {
    expect(creditNoteNoticeLines(restoreCreditNoteDraft(draftOf({ ledgerId: '4', invoiceIds: [7], reason: 'x', ticksDropped: true }), serialExisting)!)).toEqual(['1 invoice was taken off: it was cancelled.']);
    expect(restoreCreditNoteDraft(draftOf({ ledgerId: '4', invoiceIds: [5], noteType: 'discount', ticksDropped: true }), serialExisting)!.hadSerialTicks).toBe(false);
  });
});

describe('waiting for who is signed in', () => {
  it('does not settle the dialog before the user is known: the kept draft would be missed and then written over', () => {
    expect(creditNoteDraftReadiness({ listsReady: true, draftKey: null, profileLoaded: false })).toBe('wait');
    expect(creditNoteDraftReadiness({ listsReady: true, draftKey: 'form_draft:7:3:credit-note:new', profileLoaded: true })).toBe('ready');
  });
  it('waits for the lists whoever is signed in', () => {
    expect(creditNoteDraftReadiness({ listsReady: false, draftKey: 'form_draft:7:3:credit-note:new', profileLoaded: true })).toBe('wait');
    expect(creditNoteDraftReadiness({ listsReady: false, draftKey: null, profileLoaded: true })).toBe('wait');
  });
  it('shows the form without a draft when the sign-in check failed, not "Loading" for good', () => {
    expect(creditNoteDraftReadiness({ listsReady: true, draftKey: null, profileLoaded: true })).toBe('cannot-keep');
  });
});

describe('the link and the dialog opening (acceptance 1 to 4)', () => {
  const stored = draftOf({ ledgerId: '4', invoiceIds: [5, 6] });
  const none = { ledgerId: '', invoiceId: '' };
  const decide = (over: Partial<Parameters<typeof creditNoteOpenDecision>[0]> = {}) => creditNoteOpenDecision({
    link: none, stored, formHasInput: false, formIsUntouchedLink: false, ...over,
  });

  it('a reload: the address the form wrote itself names the draft\'s customer and one of its bills, so the draft comes back', () => {
    expect(decide({ link: { ledgerId: '4', invoiceId: '5' } })).toBe('restore');
    expect(decide({ link: { ledgerId: '4', invoiceId: '' } })).toBe('restore');
    expect(decide({ link: { ledgerId: '', invoiceId: '6' } })).toBe('restore');
  });

  it('another customer or another bill: the link wins', () => {
    expect(decide({ link: { ledgerId: '9', invoiceId: '' } })).toBe('link-wins');
    expect(decide({ link: { ledgerId: '4', invoiceId: '77' } })).toBe('link-wins');
    expect(decide({ link: { ledgerId: '', invoiceId: '77' } })).toBe('link-wins');
  });

  it('a link with no draft kept is just the link', () => {
    expect(decide({ link: { ledgerId: '4', invoiceId: '5' }, stored: null })).toBe('link-wins');
  });

  it('the same-one rule on its own', () => {
    expect(linkMatchesCreditNoteDraft(stored, { ledgerId: '4', invoiceId: '5' })).toBe(true);
    expect(linkMatchesCreditNoteDraft(stored, { ledgerId: '5', invoiceId: '5' })).toBe(false);
    expect(linkMatchesCreditNoteDraft(stored, none)).toBe(false);
  });

  it('the list page opened with New credit note and nothing in the address brings the draft back', () => {
    expect(decide()).toBe('restore');
    expect(decide({ stored: null })).toBe('nothing');
  });

  it('closing with the cross or Esc and opening again shows the form as it is, with the notice', () => {
    expect(decide({ formHasInput: true })).toBe('notice-current');
    expect(decide({ formHasInput: true, stored: null })).toBe('notice-current');
  });

  it('a form that only came from a link and was never changed does not stand in the way of the kept draft', () => {
    expect(decide({ formHasInput: true, formIsUntouchedLink: true })).toBe('restore');
    expect(decide({ formHasInput: true, formIsUntouchedLink: true, stored: null })).toBe('nothing');
  });
});

describe('keeping, expiry, save, Start fresh and logout (acceptance 6)', () => {
  const key = formDraftKey(7, 3, NEW_CREDIT_NOTE_DRAFT_FORM);
  const kept = draftOf({ ledgerId: '4', invoiceIds: [5] });

  it('saves and reads back, with the time it was saved', () => {
    const storage = fakeStorage();
    writeFormDraft(key, kept, storage, 1_000);
    expect(readFormDraft<CreditNoteDraft>(key, storage, 2_000)).toEqual({ savedAt: 1_000, value: kept });
  });

  it('is dropped after 7 days, kept at 7 days', () => {
    const storage = fakeStorage();
    writeFormDraft(key, kept, storage, 0);
    expect(readFormDraft(key, storage, FORM_DRAFT_MAX_AGE_MS)).not.toBeNull();
    expect(readFormDraft(key, storage, FORM_DRAFT_MAX_AGE_MS + 1)).toBeNull();
    expect(storage.data.size).toBe(0);
  });

  it('logout clears it with every other kept draft', () => {
    const storage = fakeStorage();
    writeFormDraft(key, kept, storage);
    writeFormDraft(formDraftKey(7, 3, 'challan:new'), { x: 1 }, storage);
    clearAllFormDrafts(storage);
    expect(storage.data.size).toBe(0);
  });

  it('Start fresh and a saved note clear it', () => {
    const storage = fakeStorage();
    writeFormDraft(key, kept, storage);
    clearFormDraft(key, storage);
    expect(readFormDraft(key, storage)).toBeNull();
  });
});

describe('the notice (acceptance 7)', () => {
  const html = (direction: 'outward' | 'inward', extraLines: string[] = [], customerDropped = false) => renderToString(createElement(KeptDraftNotice, {
    title: CREDIT_NOTE_NOTICE_TITLE,
    savedAt: Date.now(),
    saveLabel: creditNoteSaveLabel(direction),
    droppedItems: 0,
    customerDropped,
    extraLines,
    onStartFresh: () => {},
  }));

  it('has the agreed wording for a customer\'s note', () => {
    const out = html('outward');
    expect(CREDIT_NOTE_NOTICE_TITLE).toBe('We kept your unfinished credit note');
    expect(out).toContain('We kept your unfinished credit note');
    expect(out).toContain('Check it, then tap <strong>Create credit note</strong>.');
    expect(out).toContain('Start fresh');
    expect(out).toContain('link-button--tap');
  });

  it('names the supplier button for a supplier\'s note', () => {
    expect(html('inward')).toContain('Check it, then tap <strong>Save supplier credit note</strong>.');
  });

  it('shows the cancelled-bill and serial lines under the body, and the existing customer line', () => {
    const out = html('outward', ['1 invoice was taken off: it was cancelled.', CREDIT_NOTE_SERIAL_LINE], true);
    expect(out).toContain("The customer was taken off: they&#x27;re no longer in your Ledgers.");
    expect(out).toContain('1 invoice was taken off: it was cancelled.');
    expect(out).toContain('Tick the serial numbers again.');
  });

  it('takes the name from the one function the submit button uses', () => {
    const page = fs.readFileSync(path.resolve(__dirname, '../pages/CreditNotesPage.tsx'), 'utf8');
    expect(creditNoteSaveLabel('outward')).toBe('Create credit note');
    expect(creditNoteSaveLabel('inward')).toBe('Save supplier credit note');
    expect(page).toContain(': creditNoteSaveLabel(direction)}');
    expect(page).toContain('saveLabel={creditNoteSaveLabel(direction)}');
    expect(page).not.toContain("'Save supplier credit note'");
  });
});
