import { beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_INVOICE_COMPOSER_PREFS,
  readInvoiceComposerPrefs,
  updateInvoiceComposerPrefs,
} from './invoiceComposerPrefs.ts';

const KEY = 'invoice_composer_prefs';

/* These tests run in vitest's default node environment — the project installs
   no DOM implementation — so storage is stubbed in memory. Only the four
   members this module touches are implemented. */
function installMemoryStorage() {
  let store: Record<string, string> = {};
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => (key in store ? store[key] : null),
      setItem: (key: string, value: string) => { store[key] = String(value); },
      removeItem: (key: string) => { delete store[key]; },
      clear: () => { store = {}; },
    },
  });
}

installMemoryStorage();

describe('invoice composer preferences', () => {
  beforeEach(() => localStorage.clear());

  it('falls back to defaults when nothing is stored', () => {
    expect(readInvoiceComposerPrefs()).toEqual(DEFAULT_INVOICE_COMPOSER_PREFS);
  });

  it('round-trips a selection', () => {
    updateInvoiceComposerPrefs({ taxInclusive: true, dueDateMode: 'days', dueDateDays: '30' });
    const prefs = readInvoiceComposerPrefs();
    expect(prefs.taxInclusive).toBe(true);
    expect(prefs.dueDateMode).toBe('days');
    expect(prefs.dueDateDays).toBe('30');
  });

  it('merges a patch instead of replacing the whole record', () => {
    updateInvoiceComposerPrefs({ taxInclusive: true });
    updateInvoiceComposerPrefs({ applyRoundOff: true });
    const prefs = readInvoiceComposerPrefs();
    expect(prefs.taxInclusive).toBe(true);
    expect(prefs.applyRoundOff).toBe(true);
  });

  it('ignores malformed JSON', () => {
    localStorage.setItem(KEY, '{not json');
    expect(readInvoiceComposerPrefs()).toEqual(DEFAULT_INVOICE_COMPOSER_PREFS);
  });

  it('ignores a stored value that is not an object', () => {
    localStorage.setItem(KEY, '"just a string"');
    expect(readInvoiceComposerPrefs()).toEqual(DEFAULT_INVOICE_COMPOSER_PREFS);
    localStorage.setItem(KEY, 'null');
    expect(readInvoiceComposerPrefs()).toEqual(DEFAULT_INVOICE_COMPOSER_PREFS);
  });

  it('rejects field values of the wrong type or an unknown due-date mode', () => {
    localStorage.setItem(
      KEY,
      JSON.stringify({
        showMoreOptions: 'yes',
        showAdvanced: 'yes',
        taxInclusive: 1,
        applyRoundOff: null,
        dueDateMode: 'whenever',
        dueDateDays: 'thirty',
        invoiceDiscountType: 'barter',
      }),
    );
    expect(readInvoiceComposerPrefs()).toEqual(DEFAULT_INVOICE_COMPOSER_PREFS);
  });

  it('keeps the good fields of a partially bad record', () => {
    localStorage.setItem(KEY, JSON.stringify({ taxInclusive: true, dueDateMode: 'whenever' }));
    const prefs = readInvoiceComposerPrefs();
    expect(prefs.taxInclusive).toBe(true);
    expect(prefs.dueDateMode).toBe('none');
  });

  it('never carries a per-invoice discount value across', () => {
    updateInvoiceComposerPrefs({ invoiceDiscountType: 'net' });
    const raw = localStorage.getItem(KEY) ?? '';
    expect(raw).not.toContain('invoiceDiscountValue');
    expect(Object.keys(readInvoiceComposerPrefs())).not.toContain('invoiceDiscountValue');
  });
  /* One round trip per remembered choice (#1214: they must all survive the move
     of their controls into More options). */
  it.each([
    ['showMoreOptions', true],
    ['taxInclusive', true],
    ['applyRoundOff', true],
    ['dueDateMode', 'exact'],
    ['dueDateMode', 'days'],
    ['dueDateDays', '45'],
    ['invoiceDiscountType', 'net'],
    ['scanBeep', false],
    ['showLineExtras', true],
  ] as const)('remembers %s = %s', (key, value) => {
    updateInvoiceComposerPrefs({ [key]: value });
    expect(readInvoiceComposerPrefs()[key]).toBe(value);
    // Only that one changed.
    expect({ ...readInvoiceComposerPrefs(), [key]: DEFAULT_INVOICE_COMPOSER_PREFS[key] }).toEqual(DEFAULT_INVOICE_COMPOSER_PREFS);
  });

  it('reads the old "Advanced options" choice (showAdvanced) as More options, so nobody loses it', () => {
    localStorage.setItem(KEY, JSON.stringify({ showAdvanced: true, taxInclusive: true }));
    expect(readInvoiceComposerPrefs().showMoreOptions).toBe(true);
    localStorage.setItem(KEY, JSON.stringify({ showAdvanced: false }));
    expect(readInvoiceComposerPrefs().showMoreOptions).toBe(false);
  });

  it('lets a stored More options choice win over the old key', () => {
    localStorage.setItem(KEY, JSON.stringify({ showAdvanced: true, showMoreOptions: false }));
    expect(readInvoiceComposerPrefs().showMoreOptions).toBe(false);
  });

  it('moves the old key over on the next save and keeps the other choices', () => {
    localStorage.setItem(KEY, JSON.stringify({ showAdvanced: true, applyRoundOff: true }));
    updateInvoiceComposerPrefs({ dueDateMode: 'days' });
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    expect(raw.showAdvanced).toBeUndefined();
    expect(raw.showMoreOptions).toBe(true);
    expect(raw.applyRoundOff).toBe(true);
    expect(raw.dueDateMode).toBe('days');
  });

  it('stores no per-invoice fact: whether a line\'s discount or note is open, but never its values', () => {
    updateInvoiceComposerPrefs({ showMoreOptions: true, taxInclusive: true, showLineExtras: true });
    expect(Object.keys(readInvoiceComposerPrefs()).sort()).toEqual(
      ['applyRoundOff', 'dueDateDays', 'dueDateMode', 'invoiceDiscountType', 'scanBeep', 'showLineExtras', 'showMoreOptions', 'taxInclusive'],
    );
    const raw = localStorage.getItem(KEY) ?? '';
    expect(raw).not.toMatch(/discount_value|description/);
  });

  it('opens "+ Discount or note" on new lines only once it was last left open (#1219)', () => {
    expect(readInvoiceComposerPrefs().showLineExtras).toBe(false);
    updateInvoiceComposerPrefs({ showLineExtras: true });
    expect(readInvoiceComposerPrefs().showLineExtras).toBe(true);
    // A record saved before the pref existed keeps every other choice and starts closed.
    localStorage.setItem(KEY, JSON.stringify({ showMoreOptions: true, scanBeep: false }));
    expect(readInvoiceComposerPrefs()).toEqual({ ...DEFAULT_INVOICE_COMPOSER_PREFS, showMoreOptions: true, scanBeep: false });
    localStorage.setItem(KEY, JSON.stringify({ showLineExtras: 'yes' }));
    expect(readInvoiceComposerPrefs().showLineExtras).toBe(false);
  });
});
