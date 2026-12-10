import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { placeOfSupplyMode } from './composerLayout';
import { isInterstatePlaceOfSupply, resolvePlaceOfSupply, takesPlaceOfSupply } from '../../utils/gstStates';

/* #1583. A quotation or proforma takes a place of supply as a sales bill does. The
   tests run without a DOM, so how the composer wires it is read from the source; the
   rules themselves are the pure functions below. */
const page = readFileSync(fileURLToPath(new URL('./InvoicesPageView.tsx', import.meta.url)), 'utf8');
const body = (name: string) => {
  const start = page.indexOf(`function ${name}(`);
  expect(start, name).toBeGreaterThan(0);
  return page.slice(start, page.indexOf('\n  }\n', start));
};

const SHOP = '27ABCDE1234F1Z0'; // Maharashtra
const shown = (voucherType: string, placeOfSupply: string, defaultPlaceOfSupply = '27') => placeOfSupplyMode({
  applies: takesPlaceOfSupply(voucherType) && Boolean(SHOP.trim()),
  ledgerId: '7',
  placeOfSupply,
  defaultPlaceOfSupply,
  warning: null,
  changeOpened: false,
});

describe('place of supply on a quotation or proforma', () => {
  it('shows the one-line summary at the shop\'s state and the field once it differs, as on a sales bill', () => {
    for (const type of ['sales', 'quotation', 'proforma']) {
      expect(shown(type, '27')).toBe('line');
      expect(shown(type, '29')).toBe('field');
    }
    expect(shown('purchase', '29')).toBe('none');
    expect(shown('receipt', '27')).toBe('none');
  });

  it('a customer with no GSTIN starts at the shop\'s state, one with a GSTIN at its state', () => {
    expect(resolvePlaceOfSupply(null, '7', SHOP, null)).toBe('27');
    expect(resolvePlaceOfSupply(null, '7', SHOP, '29ABCDE1234F1ZW')).toBe('29');
    expect(resolvePlaceOfSupply({ ledgerId: '7', code: '29' }, '7', SHOP, null)).toBe('29');
    expect(isInterstatePlaceOfSupply('29', SHOP)).toBe(true);
  });

  it('decides the tax heads in the composer for every document that takes one', () => {
    expect(page).toContain('const composerInterstateSupply = takesPlaceOfSupply(voucherType) && placeOfSupply');
    expect(page).toContain('applies: takesPlaceOfSupply(voucherType) && Boolean(company?.gst?.trim()),');
  });

  it('is sent with the quotation', () => {
    expect(body('submitQuotation')).toContain('place_of_supply: placeOfSupply || null,');
  });

  it('opens a saved quotation at the place it was saved with', () => {
    const edit = body('startEditingQuotation');
    expect(edit).toContain('quotation.place_of_supply ? { ledgerId: String(quotation.ledger_id), code: quotation.place_of_supply } : null');
    expect(edit).toContain('setPlaceOfSupplyChoice(savedPlace);');
    expect(edit).toContain('setSavedPlaceOfSupply(savedPlace);');
  });

  it('Convert starts at the quotation\'s place, else where a new bill would', () => {
    const convert = body('startConverting');
    expect(convert).toContain("setPlaceOfSupplyChoice({ ledgerId: String(invoice.ledger_id), code: invoice.place_of_supply });");
    expect(convert).toContain('setPlaceOfSupplyChoice(null);');
  });
});
