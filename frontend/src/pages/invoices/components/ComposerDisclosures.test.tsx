import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LineDetailsToggle, MORE_OPTIONS_ID, MoreOptionsToggle, PlaceOfSupplyLine, PricesIncludeGstNote } from './ComposerDisclosures';

const noop = () => undefined;
const text = (html: string) => html.replace(/<!-- -->/g, '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();

describe('MoreOptionsToggle', () => {
  it('is a disclosure button with a chevron, not a checkbox, and names what is inside while closed', () => {
    const html = renderToString(<MoreOptionsToggle open={false} hint="Due date, reference" onToggle={noop} />);
    expect(html).toMatch(/^<button type="button"/);
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain(`aria-controls="${MORE_OPTIONS_ID}"`);
    expect(html).not.toContain('checkbox');
    expect(html).toContain('<svg');
    expect(html).toContain('<span class="form-advanced-toggle__label">More options</span>');
    expect(html).toContain('<span class="form-advanced-toggle__hint">Due date, reference</span>');
  });

  it('drops the hint once open', () => {
    const html = renderToString(<MoreOptionsToggle open hint="Due date, reference" onToggle={noop} />);
    expect(html).toContain('aria-expanded="true"');
    expect(html).not.toContain('form-advanced-toggle__hint');
    expect(text(html)).toBe('More options');
  });
});

describe('PlaceOfSupplyLine', () => {
  it('says the state and the tax heads, with Change', () => {
    expect(text(renderToString(<PlaceOfSupplyLine code="29" interstate={false} onChange={noop} />)))
      .toBe('Place of supply: Karnataka (29) · CGST + SGST · Change');
    const igst = renderToString(<PlaceOfSupplyLine code="27" interstate onChange={noop} />);
    expect(text(igst)).toBe('Place of supply: Maharashtra (27) · IGST · Change');
    expect(igst).toContain('aria-label="Change place of supply"');
    expect(igst).toMatch(/<span class="composer-nowrap">·.*<button[^>]*>Change<\/button><\/span>/);
  });
});

describe('PricesIncludeGstNote', () => {
  it('is a small muted note with Change', () => {
    const html = renderToString(<PricesIncludeGstNote onChange={noop} />);
    expect(html).toContain('class="muted-text composer-items-note"');
    expect(text(html)).toBe('Prices include GST · Change');
    expect(html).toMatch(/<span class="composer-nowrap">·.*<button[^>]*>Change<\/button><\/span>/);
  });
});

describe('LineDetailsToggle', () => {
  it('is a 44px link-button "+ Discount or note" naming its line', () => {
    const html = renderToString(<LineDetailsToggle lineNumber={2} onOpen={noop} />);
    expect(html).toContain('link-button link-button--tap');
    expect(html).toContain('aria-label="Discount or note, line 2"');
    expect(text(html)).toBe('Discount or note');
    expect(html).toContain('<svg');
  });
});

/* The composer renders its form only after data loads (effects), which
   renderToString cannot run, so where each control sits is checked in the source. */
describe('composer layout, issue 1214', () => {
  const source = readFileSync(fileURLToPath(new URL('../InvoicesPageView.tsx', import.meta.url)), 'utf8');
  const at = (needle: string) => {
    const index = source.indexOf(needle);
    expect(index, needle).toBeGreaterThan(-1);
    return index;
  };

  it('puts the moved controls inside More options, after the totals', () => {
    const toggle = at('<MoreOptionsToggle');
    const body = at('id={MORE_OPTIONS_ID}');
    expect(at('<ComposerTotals')).toBeLessThan(toggle);
    for (const control of ['id="invoice-due-mode"', 'id="invoice-reference-notes"', 'id="invoice-supplier-ref"', 'id="invoice-shipping-same"', 'id="invoice-apply-round-off"', 'id="invoice-tax-inclusive"', 'composer-more-options__stock']) {
      expect(at(control), control).toBeGreaterThan(body);
    }
  });

  it('remembers More options in the composer prefs, from the tap only', () => {
    expect(source).toContain('updateInvoiceComposerPrefs({ showMoreOptions: open })');
    expect(source).not.toContain('showAdvanced');
    expect(source).not.toContain('Advanced options</span>');
  });

  it('drops the New product link; the picker makes products', () => {
    expect(source).not.toMatch(/>\s*New product\s*</);
    expect(source).toContain('onCreateNew={(name) => openProductCreateFromLine(name, item.id)}');
  });

  it('puts "+ Add line item" right under the lines, before the totals', () => {
    expect(at('Add line item\n')).toBeLessThan(at('<ComposerTotals'));
    expect(at('<LineDetailsToggle')).toBeLessThan(at('Add line item\n'));
  });

  it('shows the bill type row instead of the Voucher type select by default', () => {
    expect(at('<BillTypeRow')).toBeLessThan(at('<VoucherTypeSelect'));
    expect(source).toMatch(/showBillTypeRow\(\{\s*urlPicksDocument/);
  });

  it('keeps the place-of-supply field for the cases that need it', () => {
    expect(source).toContain("placeOfSupplyShown === 'line'");
    expect(source).toContain("placeOfSupplyShown === 'field'");
    expect(at('<PlaceOfSupplyLine')).toBeLessThan(at('<PlaceOfSupplyField'));
  });

  it('says "Prices include GST" in the Items header only while it is on', () => {
    expect(source).toMatch(/\{taxInclusive \? \(\s*<PricesIncludeGstNote/);
  });
});
