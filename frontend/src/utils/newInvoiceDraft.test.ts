import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createItem } from '../pages/invoices/types';
import {
  hasRealInput,
  keptDraftDroppedLines,
  keptDraftWhen,
  keptNoticeStays,
  newInvoiceDraftFrom,
  restoreNewInvoiceDraft,
  type NewInvoiceDraft,
} from './newInvoiceDraft';

const today = '2026-12-12';
const form = (over: Partial<Parameters<typeof newInvoiceDraftFrom>[0]> = {}) => newInvoiceDraftFrom({
  ledgerId: '', items: [createItem(1)], referenceNotes: '', invoiceDate: today, today, ...over,
});
const lineWith = (id: number, productId: string, over = {}) => ({ ...createItem(id, productId, '100'), ...over });
const ids = (...values: string[]) => new Set(values);

describe('what counts as real input', () => {
  it('an untouched form does not', () => {
    expect(hasRealInput(form())).toBe(false);
  });
  it('changing only the date does not', () => {
    expect(hasRealInput(form({ invoiceDate: '2026-12-01' }))).toBe(false);
  });
  it('a customer does', () => {
    expect(hasRealInput(form({ ledgerId: '4' }))).toBe(true);
  });
  it('a line with an item does', () => {
    expect(hasRealInput(form({ items: [lineWith(1, '9')] }))).toBe(true);
  });
  it('a typed item name that is not saved does not', () => {
    expect(hasRealInput(form({ items: [{ ...createItem(1), typedName: 'Pen' }] }))).toBe(false);
  });
  it('notes do, spaces alone do not', () => {
    expect(hasRealInput(form({ referenceNotes: 'PO 14' }))).toBe(true);
    expect(hasRealInput(form({ referenceNotes: '   ' }))).toBe(false);
  });
});

describe('what is kept', () => {
  it('keeps the date only when the user changed it', () => {
    expect(form({ ledgerId: '4' }).invoiceDate).toBeNull();
    expect(form({ ledgerId: '4', invoiceDate: '2026-12-01' }).invoiceDate).toBe('2026-12-01');
  });
  it('keeps no bill number and no line ids', () => {
    const draft = form({ ledgerId: '4', items: [lineWith(5, '9')] });
    expect(JSON.stringify(draft)).not.toMatch(/invoice_number|"id"/);
    expect(draft.lines).toHaveLength(1);
  });
});

describe('restoring', () => {
  const draft: NewInvoiceDraft = {
    ledgerId: '4',
    lines: [
      { productId: '9', quantity: '3', unit_price: '120', description: '', discount_type: 'percentage', discount_value: '', serials: [] },
      { productId: '10', quantity: '1', unit_price: '50', description: 'x', discount_type: 'net', discount_value: '5', serials: [] },
    ],
    referenceNotes: 'PO 14',
    invoiceDate: null,
  };

  it('brings back the customer, items, quantity and price', () => {
    const restored = restoreNewInvoiceDraft(draft, { ledgerIds: ids('4'), productIds: ids('9', '10') });
    expect(restored?.ledgerId).toBe('4');
    expect(restored?.items.map((item) => [item.productId, item.quantity, item.unit_price])).toEqual([['9', '3', '120'], ['10', '1', '50']]);
    expect(restored?.items.map((item) => item.id)).toEqual([1, 2]);
    expect(restored?.nextItemId).toBe(3);
    expect(restored?.referenceNotes).toBe('PO 14');
    expect(restored?.invoiceDate).toBeNull();
    expect(restored?.droppedItems).toBe(0);
    expect(restored?.customerDropped).toBe(false);
  });

  it('leaves out an item that is gone and counts it', () => {
    const restored = restoreNewInvoiceDraft(draft, { ledgerIds: ids('4'), productIds: ids('10') });
    expect(restored?.items.map((item) => item.productId)).toEqual(['10']);
    expect(restored?.droppedItems).toBe(1);
  });

  it('leaves out a customer that is gone and counts it', () => {
    const restored = restoreNewInvoiceDraft(draft, { ledgerIds: ids(), productIds: ids('9', '10') });
    expect(restored?.ledgerId).toBe('');
    expect(restored?.customerDropped).toBe(true);
    expect(restored?.items).toHaveLength(2);
  });

  it('gives one empty line, not none, when every item is gone but notes remain', () => {
    const restored = restoreNewInvoiceDraft({ ...draft, ledgerId: '' }, { ledgerIds: ids(), productIds: ids() });
    expect(restored?.items).toHaveLength(1);
    expect(restored?.items[0].productId).toBe('');
    expect(restored?.droppedItems).toBe(2);
  });

  it('gives nothing when nothing is left', () => {
    expect(restoreNewInvoiceDraft({ ...draft, referenceNotes: '' }, { ledgerIds: ids(), productIds: ids() })).toBeNull();
  });

  it('keeps a date the user changed', () => {
    expect(restoreNewInvoiceDraft({ ...draft, invoiceDate: '2026-12-01' }, { ledgerIds: ids('4'), productIds: ids('9') })?.invoiceDate).toBe('2026-12-01');
  });

  it('never brings back a bill number, even from a hand-edited draft', () => {
    const restored = restoreNewInvoiceDraft({ ...draft, invoice_number: 'INV-9' } as unknown as NewInvoiceDraft, { ledgerIds: ids('4'), productIds: ids('9') });
    expect(JSON.stringify(restored)).not.toContain('INV-9');
  });

  it.each([null, 'x', 5, {}, { ledgerId: 4, lines: [], referenceNotes: '', invoiceDate: null }, { ledgerId: '', lines: 'no', referenceNotes: '', invoiceDate: null }])('ignores a malformed draft %#', (value) => {
    expect(restoreNewInvoiceDraft(value, { ledgerIds: ids('4'), productIds: ids('9') })).toBeNull();
  });
});

describe('notice text', () => {
  const at = (...parts: [number, number, number, number, number]) => new Date(...parts).getTime();
  const now = at(2026, 11, 12, 15, 0);

  it('says today, yesterday or the date, with the time in lower-case am/pm', () => {
    expect(keptDraftWhen(at(2026, 11, 12, 10, 42), now)).toBe('today, 10:42 am');
    expect(keptDraftWhen(at(2026, 11, 11, 18, 10), now)).toBe('yesterday, 6:10 pm');
    expect(keptDraftWhen(at(2026, 11, 9, 18, 10), now)).toBe('9 Dec, 6:10 pm');
    expect(keptDraftWhen(at(2026, 11, 12, 0, 5), now)).toBe('today, 12:05 am');
    expect(keptDraftWhen(at(2026, 11, 12, 12, 0), now)).toBe('today, 12:00 pm');
  });

  it('names what was taken off', () => {
    expect(keptDraftDroppedLines(0, false)).toEqual([]);
    expect(keptDraftDroppedLines(1, false)).toEqual(["1 item was taken off: it's no longer in your Catalogue."]);
    expect(keptDraftDroppedLines(2, true)).toEqual([
      "2 items were taken off: they're no longer in your Catalogue.",
      "The customer was taken off: they're no longer in your Ledgers.",
    ]);
  });
});

describe('keptNoticeStays (#870, Naina\'s must)', () => {
  it('stays while the form is unchanged on a plain sales bill', () => {
    expect(keptNoticeStays('snap-a', 'snap-a', true)).toBe(true);
  });

  it('goes when anything in the form changes', () => {
    expect(keptNoticeStays('snap-a', 'snap-b', true)).toBe(false);
  });

  it('goes when the Bill type changes away from a plain sales bill, even with the form unchanged', () => {
    // The snapshot holds no Bill type, so only eligibility sees a switch to Quotation.
    expect(keptNoticeStays('snap-a', 'snap-a', false)).toBe(false);
  });
});

describe('kept-bill notice wiring in the composer', () => {
  const view = fs.readFileSync(path.resolve(__dirname, '../pages/invoices/InvoicesPageView.tsx'), 'utf8');

  it('hides the notice through keptNoticeStays with draftEligible', () => {
    expect(view).toContain('!keptNoticeStays(keptNotice.snapshot, currentDraftSnapshot, draftEligible)');
    expect(view).toContain('[keptNotice, currentDraftSnapshot, draftEligible]');
  });

  it('only renders the notice on a bill the draft applies to', () => {
    expect(view).toContain('{keptNotice && draftEligible ? (');
  });
});
