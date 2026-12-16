import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createItem } from '../pages/invoices/types';
import {
  draftIsKept,
  hasRealInput,
  keptDraftDroppedLines,
  keptTypeNoun,
  keptDraftWhen,
  draftFormName,
  draftKindOf,
  keptNoticeStays,
  keptNoticeTitle,
  newInvoiceDraftFrom,
  restoredValidUntil,
  restoresOnSwitch,
  restoreNewInvoiceDraft,
  switchesComposer,
  NEW_PROFORMA_DRAFT_FORM,
  NEW_QUOTATION_DRAFT_FORM,
  type DraftKind,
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
    expect(view).toContain('{keptNotice && draftEligible && keptNotice.kind === draftKind ? (');
  });
});

describe('a purchase bill keeps its own draft (#870, step 2)', () => {
  const purchase = (over: Partial<Parameters<typeof newInvoiceDraftFrom>[0]> = {}) => newInvoiceDraftFrom({
    ledgerId: '', items: [createItem(1)], referenceNotes: '', invoiceDate: today, today, ...over,
  }, 'purchase');

  it('has its own key, apart from the sales one', () => {
    expect(draftFormName('sales')).toBe('invoice:new');
    expect(draftFormName('purchase')).toBe('invoice:new:purchase');
    expect(draftKindOf('sales')).toBe('sales');
    expect(draftKindOf('purchase')).toBe('purchase');
    expect(draftKindOf('payment')).toBeNull();
  });

  it('titles the notice by type; the sales title is unchanged', () => {
    expect(keptNoticeTitle('sales')).toBe('We kept your unfinished bill');
    expect(keptNoticeTitle('purchase')).toBe('We kept your unfinished purchase bill');
  });

  it('keeps the supplier, the lines with serials, a changed date and the Supplier Invoice #', () => {
    const draft = purchase({
      ledgerId: '4', items: [lineWith(1, '9', { serials: ['S1', 'S2'] })], invoiceDate: '2026-12-01', supplierInvoiceNumber: 'SUP-77',
    });
    expect(draft).toMatchObject({ ledgerId: '4', invoiceDate: '2026-12-01', supplierInvoiceNumber: 'SUP-77' });
    expect(draft.lines[0].serials).toEqual(['S1', 'S2']);
  });

  it('neither keeps nor restores Reference Notes', () => {
    expect(purchase({ ledgerId: '4', referenceNotes: 'PO 14' }).referenceNotes).toBe('');
    const stored = { ...purchase({ ledgerId: '4', supplierInvoiceNumber: 'S' }), referenceNotes: 'PO 14' };
    const restored = restoreNewInvoiceDraft(stored, { ledgerIds: ids('4'), productIds: ids() }, 'purchase');
    expect(restored?.referenceNotes).toBe('');
    expect(restoreNewInvoiceDraft({ ...stored, ledgerId: '', supplierInvoiceNumber: '' }, { ledgerIds: ids(), productIds: ids() }, 'purchase')).toBeNull();
  });

  it('brings the Supplier Invoice # back, and a draft with only that is worth restoring', () => {
    const stored = purchase({ supplierInvoiceNumber: 'SUP-77' });
    const restored = restoreNewInvoiceDraft(stored, { ledgerIds: ids(), productIds: ids() }, 'purchase');
    expect(restored?.supplierInvoiceNumber).toBe('SUP-77');
  });

  it('a sales draft is the same shape as before (no supplier field)', () => {
    expect(Object.keys(form({ ledgerId: '4' }))).toEqual(['ledgerId', 'lines', 'referenceNotes', 'invoiceDate']);
  });

  it('a typed Supplier Invoice # counts as real input on a purchase bill; the date alone does not', () => {
    expect(hasRealInput(purchase({ supplierInvoiceNumber: 'SUP-77' }))).toBe(true);
    expect(hasRealInput(purchase({ supplierInvoiceNumber: '  ' }))).toBe(false);
    expect(hasRealInput(purchase({ invoiceDate: '2026-12-01' }))).toBe(false);
    expect(hasRealInput(purchase({ ledgerId: '4' }))).toBe(true);
    expect(hasRealInput(purchase({ items: [lineWith(1, '9')] }))).toBe(true);
  });

  describe('switching the Bill type', () => {
    const state = (over: Partial<Parameters<typeof newInvoiceDraftFrom>[0]> = {}) => ({
      ledgerId: '', items: [createItem(1)], referenceNotes: '', invoiceDate: today, today, ...over,
    });

    it('restores the other type only when nothing real is on screen', () => {
      expect(restoresOnSwitch(state(), 'purchase')).toBe(true);
      expect(restoresOnSwitch(state({ invoiceDate: '2026-12-01' }), 'sales')).toBe(true);
      expect(restoresOnSwitch(state({ ledgerId: '4' }), 'purchase')).toBe(false);
      expect(restoresOnSwitch(state({ items: [lineWith(1, '9')] }), 'sales')).toBe(false);
    });

    it('a Supplier Invoice # alone on a purchase bill: switching to Sales restores nothing and replaces nothing', () => {
      expect(restoresOnSwitch(state({ supplierInvoiceNumber: 'SUP-77' }), 'purchase')).toBe(false);
    });

    it('notes alone on a sales bill count as real input; on a purchase bill they are not shown, so they do not', () => {
      expect(restoresOnSwitch(state({ referenceNotes: 'PO 14' }), 'sales')).toBe(false);
      expect(restoresOnSwitch(state({ referenceNotes: 'PO 14' }), 'purchase')).toBe(true);
    });
  });
});

describe('purchase draft wiring in the composer (#870, step 2)', () => {
  const view = fs.readFileSync(path.resolve(__dirname, '../pages/invoices/InvoicesPageView.tsx'), 'utf8');
  const block = (name: string) => {
    const start = view.indexOf(`function ${name}(`);
    expect(start, name).toBeGreaterThan(0);
    return view.slice(start, view.indexOf('\n  }\n', start));
  };

  it('a Bill type change goes through the switch, which hides the notice and restores only on an empty screen', () => {
    expect(block('changeVoucherType')).toContain('switchKeptDraft(draftKindOf(next), true);');
    const body = block('switchKeptDraft');
    expect(body).toContain('setKeptNotice(null);');
    expect(body).toContain('restoresOnSwitch(draftFormState, from)');
    expect(body).toContain('restoreKeptDraft(to, key, data)');
    // What is on screen is not written to the new type until it changes.
    expect(body).toContain('draftSavedSnapshotRef.current = newInvoiceDraftSnapshot(newInvoiceDraftFrom(otherComposer ? emptyDraftForm : draftFormState, to))');
  });

  it('the notice title comes from the notice type', () => {
    expect(view).toContain('title={keptNoticeTitle(keptNotice.kind)}');
  });

  it('Start fresh clears only the draft of the type on screen', () => {
    const body = block('startFresh');
    expect(body).toContain('clearFormDraft(draftKey, localDraftStorage());');
    expect(body).not.toContain('draftKeyFor');
    expect(view).toContain('const draftKey = draftKeyFor(draftKind ?? \'sales\');');
  });

  it('opening the composer restores only the sales draft: the first restore uses the type on screen, Sales', () => {
    expect(view).toContain("useState<ComposerVoucherType>(() => {");
    expect(view).toContain(": 'sales';\n  });");
    expect(view).toContain("void restoreKeptDraft(draftKind ?? 'sales', draftKey, composerQuery.data);");
  });

  it('a purchase restore fills the Supplier Invoice # and leaves the notes alone', () => {
    expect(view).toContain("if (kind === 'purchase') setSupplierInvoiceNumber(restored.supplierInvoiceNumber);\n      else setReferenceNotes(restored.referenceNotes);");
  });
});

describe('a quotation and a proforma invoice keep their own drafts (#870, step 3)', () => {
  const existing = { ledgerIds: ids('4'), productIds: ids('9') };
  const offer = (kind: 'quotation' | 'proforma', over = {}) => newInvoiceDraftFrom({
    ledgerId: '4', items: [lineWith(1, '9')], referenceNotes: 'PO 14', invoiceDate: today, today, validUntil: null, ...over,
  }, kind);

  it('has a key per type, apart from the sales and purchase ones', () => {
    expect(draftFormName('quotation')).toBe('invoice:new:quotation');
    expect(draftFormName('proforma')).toBe('invoice:new:proforma');
    expect(NEW_QUOTATION_DRAFT_FORM).toBe('invoice:new:quotation');
    expect(NEW_PROFORMA_DRAFT_FORM).toBe('invoice:new:proforma');
    expect(new Set(['sales', 'purchase', 'quotation', 'proforma'].map((kind) => draftFormName(kind as 'sales'))).size).toBe(4);
  });

  it('keeps a draft for Quotation and Proforma only, not Payment or Receipt', () => {
    expect(draftKindOf('quotation')).toBe('quotation');
    expect(draftKindOf('proforma')).toBe('proforma');
    expect(draftKindOf('payment')).toBeNull();
    expect(draftKindOf('receipt')).toBeNull();
  });

  it('titles the notice by type', () => {
    expect(keptNoticeTitle('quotation')).toBe('We kept your unfinished quotation');
    expect(keptNoticeTitle('proforma')).toBe('We kept your unfinished proforma invoice');
  });

  it('keeps the customer, lines, notes and a changed date', () => {
    const draft = offer('quotation', { invoiceDate: '2026-12-01' });
    expect(draft.ledgerId).toBe('4');
    expect(draft.lines).toHaveLength(1);
    expect(draft.referenceNotes).toBe('PO 14');
    expect(draft.invoiceDate).toBe('2026-12-01');
  });

  it('keeps no Valid until while it is the default, and a picked one as picked', () => {
    expect(offer('proforma').validUntil).toBeNull();
    expect(offer('proforma', { validUntil: '2026-12-20' }).validUntil).toBe('2026-12-20');
    expect(offer('quotation', { validUntil: '' }).validUntil).toBe('');
    // Sales and purchase drafts have no such field.
    expect('validUntil' in form({ ledgerId: '4' })).toBe(false);
  });

  it('a Valid until or a date alone is not real input', () => {
    expect(hasRealInput(offer('quotation', { ledgerId: '', items: [createItem(1)], referenceNotes: '', validUntil: '2026-12-20', invoiceDate: '2026-12-01' }))).toBe(false);
  });

  it('restores a default Valid until from the restored date', () => {
    const restored = restoreNewInvoiceDraft(offer('quotation', { invoiceDate: '2026-12-01' }), existing, 'quotation')!;
    expect(restored.validUntil).toBeNull();
    expect(restoredValidUntil(restored, today)).toBe('2026-12-31');
  });

  it('restores a default Valid until from today when the date was not changed', () => {
    const restored = restoreNewInvoiceDraft(offer('proforma'), existing, 'proforma')!;
    expect(restoredValidUntil(restored, today)).toBe('2027-01-11');
  });

  it('MUST: restores a picked Valid until exactly as picked, even in the past', () => {
    const restored = restoreNewInvoiceDraft(offer('quotation', { validUntil: '2026-01-05' }), existing, 'quotation')!;
    expect(restoredValidUntil(restored, today)).toBe('2026-01-05');
    const blank = restoreNewInvoiceDraft(offer('quotation', { validUntil: '' }), existing, 'quotation')!;
    expect(restoredValidUntil(blank, today)).toBe('');
  });

  it('restores the notes on an offer, unlike a purchase bill', () => {
    expect(restoreNewInvoiceDraft(offer('quotation'), existing, 'quotation')!.referenceNotes).toBe('PO 14');
  });

  it('a sales restore never takes a Valid until from a hand-edited draft', () => {
    const edited = { ...offer('quotation', { validUntil: '2026-12-20' }) };
    expect(restoreNewInvoiceDraft(edited, existing, 'sales')!.validUntil).toBeNull();
  });

  it('rejects a draft whose Valid until is not text', () => {
    expect(restoreNewInvoiceDraft({ ...offer('quotation'), validUntil: 5 }, existing, 'quotation')).toBeNull();
  });

  it('a switch between offer types follows the step 2 rule', () => {
    const empty = { ledgerId: '', items: [createItem(1)], referenceNotes: '', invoiceDate: today, today, validUntil: null };
    expect(restoresOnSwitch(empty, 'quotation')).toBe(true);
    expect(restoresOnSwitch({ ...empty, ledgerId: '4' }, 'quotation')).toBe(false);
    expect(restoresOnSwitch({ ...empty, referenceNotes: 'x' }, 'proforma')).toBe(false);
    expect(restoresOnSwitch({ ...empty, validUntil: '2026-12-20', invoiceDate: '2026-12-02' }, 'proforma')).toBe(true);
  });
});

describe('quotation and proforma draft wiring in the composer (#870, step 3)', () => {
  const view = fs.readFileSync(path.resolve(__dirname, '../pages/invoices/InvoicesPageView.tsx'), 'utf8');
  const block = (name: string) => {
    const start = view.indexOf(`function ${name}(`);
    expect(start, name).toBeGreaterThan(0);
    return view.slice(start, view.indexOf('\n  }\n', start));
  };

  it('a composer opened as a quotation is no longer kept out of the draft', () => {
    expect(view).toContain('const draftOtherwiseEligible = !composerLocked && repeatSource === null && !draftBlockedRef.current;');
    expect(view).not.toMatch(/draftOtherwiseEligible = !openedAsQuote/);
  });

  it('opens as the type the URL names, so a sales draft is never read for it', () => {
    expect(view).toContain("documentType === 'quotation' || documentType === 'proforma' ? documentType : 'sales'");
  });

  it('edit, duplicate, repeat and conversion stay out through the URL block and the lock', () => {
    expect(view).toContain('const draftBlockedRef = useRef(blocksKeptDraft(searchParams));');
    expect(view).toContain('if (blocksKeptDraft(searchParams)) draftBlockedRef.current = true;');
    expect(view).toContain('const composerLocked = conversion !== null || challanConversion !== null || editingQuotation !== null || editingInvoiceId !== null;');
  });

  it('the notice button name is built from the same documentName as the submit button', () => {
    expect(view).toContain('saveLabel={`Create ${documentName}`}');
    expect(view).toContain("{submitting ? 'Saving...' : `${editingQuotation ? 'Update' : 'Create'} ${documentName}`}");
  });

  it('a saved quotation clears its draft', () => {
    const body = block('submitQuotation');
    expect(body).toContain('clearKeptDraftAfterSave();');
    expect(block('clearKeptDraftAfterSave')).toContain('clearFormDraft(draftKey, localDraftStorage());');
    expect(block('clearKeptDraftAfterSave')).toContain('if (!draftEligible) return;');
  });

  it('a picked Valid until is kept, and restored with the edited flag set', () => {
    expect(view).toContain('validUntil: validUntilEditedRef.current ? validUntil : null');
    expect(view).toContain('setValidUntil(restoredValidUntil(restored, draftToday));');
    expect(view).toContain('validUntilEditedRef.current = restored.validUntil !== null;');
  });

  it('leaving the offer composer by navigation goes through the switch', () => {
    expect(view).toContain("switchKeptDraft('sales');\n    setOpenedAsQuote(false);");
  });

  it('Start fresh clears only the draft of the type on screen', () => {
    expect(block('startFresh')).not.toContain('draftKeyFor');
  });
});

describe('the kept-draft notice shows every time a draft fills the form (#870, step 4)', () => {
  const view = fs.readFileSync(path.resolve(__dirname, '../pages/invoices/InvoicesPageView.tsx'), 'utf8');
  const restore = view.slice(view.indexOf('async function restoreKeptDraft('), view.indexOf('function switchKeptDraft('));

  it('no longer remembers which drafts have shown it in this page load', () => {
    expect(view).not.toContain('keptDraftsShown');
    expect(restore).not.toContain('shownKey');
  });

  it('every restore that fills the form puts the notice up, on the first open and the second', () => {
    expect(restore).toContain('setKeptNotice({ kind, savedAt: kept.savedAt, droppedItems: restored.droppedItems, customerDropped: restored.customerDropped, snapshot });');
    // The only condition left on the notice is that the restore found something to show.
    expect(restore).not.toMatch(/if \([^)]*\)\s*\{\s*[^}]*setKeptNotice/);
  });

  it('uses the shared notice component for sales, purchase, quotation and proforma', () => {
    expect(view).toContain("import KeptDraftNotice from '../../components/KeptDraftNotice';");
    expect(view).toContain('saveLabel={`Create ${documentName}`}');
  });
});

describe('an offer and a bill are two composers (#1763)', () => {
  const view = fs.readFileSync(path.resolve(__dirname, '../pages/invoices/InvoicesPageView.tsx'), 'utf8');
  const block = (name: string) => {
    const start = view.indexOf(`function ${name}(`);
    expect(start, name).toBeGreaterThan(0);
    return view.slice(start, view.indexOf('\n  }\n', start));
  };

  it('moving between an offer and a bill is another composer, in both directions', () => {
    for (const offer of ['quotation', 'proforma'] as const) {
      for (const bill of ['sales', 'purchase'] as const) {
        expect(switchesComposer(offer, bill), `${offer} to ${bill}`).toBe(true);
        expect(switchesComposer(bill, offer), `${bill} to ${offer}`).toBe(true);
      }
    }
  });

  it('Sales and Purchase, or Quotation and Proforma, stay one composer', () => {
    expect(switchesComposer('sales', 'purchase')).toBe(false);
    expect(switchesComposer('purchase', 'sales')).toBe(false);
    expect(switchesComposer('quotation', 'proforma')).toBe(false);
    expect(switchesComposer('proforma', 'quotation')).toBe(false);
  });

  it('the switch keeps the form left, clears the screen and restores the destination even with real input', () => {
    const body = block('switchKeptDraft');
    const kept = body.indexOf('flushDraft();');
    const cleared = body.indexOf('if (otherComposer) clearComposerForm();');
    expect(kept).toBeGreaterThan(0);
    expect(cleared).toBeGreaterThan(kept);
    expect(body).toContain('const otherComposer = switchesComposer(from, to);');
    expect(body).toContain('(!otherComposer && !restoresOnSwitch(draftFormState, from))');
    // A restore still counts the switch, so one that finishes after another move is dropped.
    expect(body.indexOf('draftSwitchRef.current += 1;')).toBeLessThan(body.indexOf('restoreKeptDraft(to, key, data)'));
  });

  it('clearing the form never deletes a kept draft; only Start fresh does', () => {
    const clear = block('clearComposerForm');
    expect(clear).not.toMatch(/clearFormDraft|writeFormDraft|draftPendingRef/);
    expect(clear).toContain('resetInvoiceForm();');
    expect(clear).toContain("setSelectedLedgerId('');");
    expect(block('switchKeptDraft')).not.toContain('clearFormDraft');
    expect(block('startFresh')).toContain('clearComposerForm();');
  });

  it('the cleared form is the baseline, so the destination draft is not written over before it is restored', () => {
    const empty = { ledgerId: '', items: [createItem(1)], referenceNotes: '', invoiceDate: today, supplierInvoiceNumber: '', validUntil: null, today };
    for (const kind of ['sales', 'purchase', 'quotation', 'proforma'] as const) {
      expect(hasRealInput(newInvoiceDraftFrom(empty, kind))).toBe(false);
    }
    expect(view).toContain("const emptyDraftForm = { ledgerId: '', items: [createItem(1)], referenceNotes: '', invoiceDate: draftToday, supplierInvoiceNumber: '', validUntil: null, today: draftToday };");
  });

  it('a Bill type change that clears the form keeps its own default Valid until', () => {
    const body = block('changeVoucherType');
    expect(body).toContain('const cleared = switchKeptDraft(draftKindOf(next), true);');
    expect(body).toContain('if (!cleared && isQuotationVoucher(next) && !validUntilEditedRef.current)');
  });
});

describe('what the line under Bill type may claim (#1810)', () => {
  const real = () => newInvoiceDraftFrom({ ledgerId: '7', items: [lineWith(1, '3')], referenceNotes: '', invoiceDate: today, today }, 'sales');
  const stored = (draft: NewInvoiceDraft) => JSON.parse(JSON.stringify(draft)) as unknown;

  it('names the form as a bill, a quotation or a proforma', () => {
    expect(['sales', 'purchase', 'quotation', 'proforma'].map((kind) => keptTypeNoun(kind as DraftKind)))
      .toEqual(['bill', 'bill', 'quotation', 'proforma']);
  });

  it('is only asked between an offer and a bill: Sales and Purchase keep the lines on the form', () => {
    expect(switchesComposer('sales', 'purchase')).toBe(false);
    expect(switchesComposer('proforma', 'quotation')).toBe(false);
    expect(switchesComposer('sales', 'quotation')).toBe(true);
    expect(switchesComposer('quotation', 'sales')).toBe(true);
  });

  it('is kept when the browser holds exactly what is on screen', () => {
    expect(draftIsKept(real(), stored(real()))).toBe(true);
  });

  it('is not kept when nothing real was on the form', () => {
    const empty = form();
    expect(draftIsKept(empty, stored(empty))).toBe(false);
    const dateOnly = newInvoiceDraftFrom({ ledgerId: '', items: [createItem(1)], referenceNotes: '', invoiceDate: '2026-12-20', today }, 'sales');
    expect(draftIsKept(dateOnly, stored(dateOnly))).toBe(false);
  });

  it('is not kept when storage holds nothing, or an older or broken copy', () => {
    expect(draftIsKept(real(), null)).toBe(false);
    expect(draftIsKept(real(), undefined)).toBe(false);
    expect(draftIsKept(real(), { nonsense: true })).toBe(false);
    const older = { ...real(), ledgerId: '8' };
    expect(draftIsKept(real(), stored(older))).toBe(false);
  });
});

describe('the line under Bill type in the composer (#1810)', () => {
  const view = fs.readFileSync(path.resolve(__dirname, '../pages/invoices/InvoicesPageView.tsx'), 'utf8');
  const block = (name: string) => {
    const start = view.indexOf(`function ${name}(`);
    expect(start, name).toBeGreaterThan(0);
    return view.slice(start, view.indexOf('\n  }\n', start));
  };

  it('is cleared on every Bill type change, and only a change that goes through the switch can set it', () => {
    const body = block('changeVoucherType');
    expect(body.indexOf('setKeptTypeLine(null);')).toBeGreaterThan(0);
    expect(body.indexOf('setKeptTypeLine(null);')).toBeLessThan(body.indexOf('switchKeptDraft(draftKindOf(next), true)'));
    expect(view.match(/switchKeptDraft\(/g)).toHaveLength(3); // the definition, the change and the page leave
    expect(view).toContain("switchKeptDraft('sales');\n    setOpenedAsQuote(false);");
  });

  it('is judged on what was on screen and in storage before the form is cleared, and only between an offer and a bill', () => {
    const body = block('switchKeptDraft');
    const steps = [
      'flushDraft();',
      'if (otherComposer) {',
      'draftIsKept(currentDraft, readFormDraft<NewInvoiceDraft>(draftKey, localDraftStorage())?.value)',
      // Lines carried from Sales to Purchase were never written under Purchase: without this they were lost.
      'if (draftSettled && hasRealInput(currentDraft) && !isKept()) writeFormDraft(draftKey, currentDraft, localDraftStorage());',
      'if (announce && isKept()) setKeptTypeLine({ from, companyId: activeCompanyId() });',
      'if (otherComposer) clearComposerForm();',
    ].map((step) => body.indexOf(step));
    expect(steps).not.toContain(-1);
    expect(steps).toEqual([...steps].sort((a, b) => a - b));
  });

  it('goes away when the page is left for a new bill', () => {
    expect(view).toContain("if (!reset) return;\n    setKeptTypeLine(null);\n    switchKeptDraft('sales');");
  });

  it('goes away on a save of a bill, a quotation or a payment', () => {
    expect(block('clearKeptDraftAfterSave').indexOf('setKeptTypeLine(null);')).toBeLessThan(block('clearKeptDraftAfterSave').indexOf('if (!draftEligible) return;'));
    expect(view).toContain("setSuccess('Payment voucher created successfully.');\n        setKeptTypeLine(null);");
    expect(view.match(/clearKeptDraftAfterSave\(\);/g)).toHaveLength(2);
  });

  it('is shown only for this company, on an eligible form, under the option\'s own name, in the one Bill type block both layouts use', () => {
    expect(view).toContain('keptTypeLine && draftEligible && keptTypeLine.companyId === activeCompanyId()');
    expect(view).toContain('typeOptions.find((option) => option.value === keptTypeLine.from)?.label');
    expect(view).toContain('keptLine={keptTypeLine && keptTypeLabel ? { kind: keptTypeLine.from, label: keptTypeLabel } : null}');
    expect(view.split('<VoucherTypeSelect').length - 1).toBe(1);
    const start = view.indexOf('const topBlocks = firstBillOrder');
    const first = view.slice(start, view.indexOf('    : [\n', start));
    const normal = view.slice(view.indexOf('    : [\n      <div key="bill-type"'), view.indexOf('    ];', start));
    expect(first).toContain('{billTypeBlock}');
    expect(normal).toContain('{billTypeBlock}');
  });
});
