import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/* #1800. The tests run without a DOM, so the wiring is read from the source. */
const page = readFileSync(fileURLToPath(new URL('./InvoicesPageView.tsx', import.meta.url)), 'utf8').replace(/\r\n/g, '\n');
const count = (text: string) => page.split(text).length - 1;

describe('the composer order (#1800)', () => {
  it('builds each moved field once and places it in one of two arrays', () => {
    for (const id of ['invoice-date', 'invoice-sales-person', 'quotation-valid-until', 'invoice-ledger']) {
      expect(count(`<label htmlFor="${id}"`)).toBe(1);
    }
    expect(count('const dateBlock = (')).toBe(1);
    expect(count('const customerBlock = (')).toBe(1);
    expect(count('const linesBlock = ')).toBe(1);
    expect(count('<div className="stack composer-lines"')).toBe(1);
  });

  it('puts Customer, Items, then Bill type and Invoice date in the page itself, not with CSS order', () => {
    const start = page.indexOf('const topBlocks = firstBillOrder');
    const first = page.slice(start, page.indexOf('    : [\n', start));
    expect(first.indexOf('customerBlock')).toBeLessThan(first.indexOf('linesBlock'));
    expect(first.indexOf('linesBlock')).toBeLessThan(first.indexOf('billTypeBlock'));
    expect(first.indexOf('billTypeBlock')).toBeLessThan(first.indexOf('dateBlock'));
    expect(first.indexOf('dateBlock')).toBeLessThan(first.indexOf('salesPersonBlock'));
  });

  it('keeps today\'s order in the other array, with the date beside Customer', () => {
    const start = page.indexOf('    : [\n      <div key="bill-type"');
    const today = page.slice(start, page.indexOf('    ];', start));
    expect(today.indexOf('billTypeBlock')).toBeLessThan(today.indexOf('customerBlock'));
    expect(today.indexOf('customerBlock')).toBeLessThan(today.indexOf('dateBlock'));
    expect(today.indexOf('paymentBlock')).toBeLessThan(today.indexOf('linesBlock'));
  });

  it('marks the form touched on a tap, a key or an input, not on focus', () => {
    expect(page).toContain('onPointerDownCapture={markComposerTouched}');
    expect(page).toContain('onKeyDownCapture={markComposerTouched}');
    // The bubble phase: in the capture phase the re-render loses the typed value (see composerOrder.ts).
    expect(page).toContain('onInput={markComposerTouched}');
    expect(page).not.toContain('onInputCapture={markComposerTouched}');
    expect(page).not.toContain('onFocusCapture={markComposerTouched}');
  });

  it('only takes the new order for a plain new bill, and only the flag decides the buttons', () => {
    expect(page).toContain('const composerOrderPlain = !urlPicksDocument && !composerLocked && !openedAsQuote;');
    expect(page).toContain('const createInvoiceQuiet = isNewSalesInvoice && isFirstRun(companyHasInvoice) && noItemYet;');
    expect(page).toContain("className={createInvoiceQuiet ? 'button button--ghost' : 'button button--primary'}");
  });
});
