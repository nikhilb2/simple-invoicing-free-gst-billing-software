import { describe, expect, it } from 'vitest';
import {
  editedBillsMarkHolds,
  editedBillsNotice,
  editedTickedBills,
  rememberTickedLines,
} from './creditNoteEditedBills';
import { billWasEdited, creditNoteDraftFrom, restoreCreditNoteDraft, type CreditNoteDraftBill, type CreditNoteDraftState } from './creditNoteDraft';

const bill = (id: number, lineIdList: number[], extra: Partial<{ ledger_id: number; invoice_number: string | null }> = {}) => ({
  id,
  ledger_id: 4,
  invoice_number: `INV-2026-00${id}`,
  items: lineIdList.map((lineId) => ({ id: lineId })),
  ...extra,
});

describe('editedTickedBills (issue 1818)', () => {
  const known = { 5: [31], 6: [41, 42] };

  it('finds a ticked bill whose lines have new ids', () => {
    expect(editedTickedBills({ ticked: [5], known, fresh: [bill(5, [77])], ledgerId: '4' })).toEqual([{ id: 5, label: 'INV-2026-005' }]);
  });

  it('finds nothing when the lines have the same ids, whatever the price or order', () => {
    expect(editedTickedBills({ ticked: [6], known, fresh: [bill(6, [42, 41])], ledgerId: '4' })).toEqual([]);
  });

  it('finds only the edited one of two ticked bills, in ticked order', () => {
    const fresh = [bill(5, [31]), bill(6, [90, 91])];
    expect(editedTickedBills({ ticked: [5, 6], known, fresh, ledgerId: '4' })).toEqual([{ id: 6, label: 'INV-2026-006' }]);
    expect(editedTickedBills({ ticked: [6, 5], known: { ...known, 5: [1] }, fresh, ledgerId: '4' }).map((entry) => entry.id)).toEqual([6, 5]);
  });

  it('does not match lines by position or product: the same product twice still gets new ids', () => {
    /* Two lines before, two lines after, same count and same positions, but every id is new. */
    expect(editedTickedBills({ ticked: [6], known, fresh: [bill(6, [43, 44])], ledgerId: '4' })).toHaveLength(1);
  });

  it('counts a bill moved to another customer as edited, like a kept draft does', () => {
    expect(editedTickedBills({ ticked: [5], known, fresh: [bill(5, [31], { ledger_id: 9 })], ledgerId: '4' })).toHaveLength(1);
  });

  it('leaves a bill that is gone, or has no remembered lines, to the form', () => {
    expect(editedTickedBills({ ticked: [5], known, fresh: [], ledgerId: '4' })).toEqual([]);
    expect(editedTickedBills({ ticked: [7], known, fresh: [bill(7, [1])], ledgerId: '4' })).toEqual([]);
  });

  it('labels a bill without a number as #id', () => {
    expect(editedTickedBills({ ticked: [5], known, fresh: [bill(5, [77], { invoice_number: null })], ledgerId: '4' })[0].label).toBe('#5');
  });
});

describe('rememberTickedLines', () => {
  it('remembers a bill as it is when ticked and keeps that after the list changes', () => {
    const first = rememberTickedLines({}, [5], [bill(5, [31])]);
    expect(first).toEqual({ 5: [31] });
    /* The list is read again with new ids: what was remembered is not overwritten. */
    expect(rememberTickedLines(first, [5], [bill(5, [77])])).toEqual({ 5: [31] });
  });

  it('sorts the ids and forgets a bill that is unticked, so ticking it again starts from its new lines', () => {
    expect(rememberTickedLines({}, [6], [bill(6, [42, 41])])).toEqual({ 6: [41, 42] });
    expect(rememberTickedLines({ 5: [31] }, [], [bill(5, [77])])).toEqual({});
    expect(rememberTickedLines({}, [5], [bill(5, [77])])).toEqual({ 5: [77] });
  });

  it('waits for a ticked bill that is not in the list yet', () => {
    expect(rememberTickedLines({}, [5], [])).toEqual({});
  });
});

describe('one rule with the kept draft (issue 1818)', () => {
  const draftBill = (id: number, ledgerId: number, lineIdList: number[]): CreditNoteDraftBill => ({
    id,
    ledger_id: ledgerId,
    voucher_type: 'sales',
    status: 'active',
    items: lineIdList.map((lineId) => ({ id: lineId, quantity: 10, returned_quantity: 0 })),
  });
  const state = (bills: CreditNoteDraftBill[]): CreditNoteDraftState => ({
    direction: 'outward', ledgerId: '4', invoiceIds: bills.map((entry) => entry.id), invoices: bills, noteType: 'return',
    quantities: {}, discountAmounts: {}, serialTicks: {}, ticksDropped: false, reason: '', supplierNoteNumber: '',
    supplierNoteDate: '', dateChoice: null, today: '2026-12-17',
  });

  it.each([
    ['same lines', draftBill(5, 4, [31]), false],
    ['new line ids', draftBill(5, 4, [77]), true],
    ['another customer', draftBill(5, 9, [31]), true],
  ])('billWasEdited and a restored draft agree: %s', (_name, now, edited) => {
    const kept = creditNoteDraftFrom(state([draftBill(5, 4, [31])]));
    expect(billWasEdited(now, '4', kept.invoiceLines?.['5'])).toBe(edited);
    const restored = restoreCreditNoteDraft(kept, { ledgerIds: new Set(['4']), invoices: [now] })!;
    expect(restored.editedInvoices).toBe(edited ? 1 : 0);
  });
});

describe('editedBillsNotice', () => {
  it('names the one bill', () => {
    expect(editedBillsNotice(['INV-2026-001'])).toEqual({
      headline: 'INV-2026-001 was taken off: it was edited after you picked it.',
      body: 'Tick it again and check the quantity.',
    });
  });

  it('counts two or more', () => {
    expect(editedBillsNotice(['INV-1', 'INV-2'])).toEqual({
      headline: '2 invoices were taken off: they were edited after you picked them.',
      body: 'Tick them again and check the quantities.',
    });
  });

  it('is nothing for no bill', () => {
    expect(editedBillsNotice([])).toBeNull();
  });
});

describe('editedBillsMarkHolds', () => {
  const mark = { labels: ['INV-1'], ledgerId: '4', direction: 'outward', remaining: [6] };

  it('holds while the form is as the take-off left it', () => {
    expect(editedBillsMarkHolds(mark, { ledgerId: '4', direction: 'outward', ticked: [6] })).toBe(true);
  });

  it('ends on a tick, an untick, another customer or another direction', () => {
    expect(editedBillsMarkHolds(mark, { ledgerId: '4', direction: 'outward', ticked: [6, 5] })).toBe(false);
    expect(editedBillsMarkHolds(mark, { ledgerId: '4', direction: 'outward', ticked: [] })).toBe(false);
    expect(editedBillsMarkHolds(mark, { ledgerId: '9', direction: 'outward', ticked: [6] })).toBe(false);
    expect(editedBillsMarkHolds(mark, { ledgerId: '4', direction: 'inward', ticked: [6] })).toBe(false);
    expect(editedBillsMarkHolds(null, { ledgerId: '4', direction: 'outward', ticked: [] })).toBe(false);
  });
});
