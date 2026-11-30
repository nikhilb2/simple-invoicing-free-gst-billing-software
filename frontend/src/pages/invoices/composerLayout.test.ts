import { describe, expect, it } from 'vitest';
import {
  lineDetailsOpen,
  lineGstLabel,
  lineHasDetails,
  moreOptionsSummary,
  placeOfSupplyLineText,
  placeOfSupplyMode,
} from './composerLayout';
import { resolvePlaceOfSupply } from '../../utils/gstStates';

describe('moreOptionsSummary', () => {
  it('names everything inside on a sales invoice, in the order of the issue', () => {
    expect(moreOptionsSummary({ voucherType: 'sales', inUse: [] }))
      .toBe('Due date, reference, shipping, round off, prices include GST, stock');
  });

  it('leaves out what a document does not have', () => {
    expect(moreOptionsSummary({ voucherType: 'quotation', inUse: [] }))
      .toBe('Reference, shipping, round off, prices include GST, stock');
    expect(moreOptionsSummary({ voucherType: 'purchase', inUse: [] }))
      .toBe('Due date, reference, round off, prices include GST, stock');
  });

  it('says what is in use instead, as the Advanced options row did', () => {
    expect(moreOptionsSummary({ voucherType: 'sales', inUse: ['due date', 'round off'] }))
      .toBe('In use: due date · round off');
  });
});

describe('+ Discount or note', () => {
  const line = { id: 3, discount_value: '', description: '' };

  it('is closed by default', () => {
    expect(lineHasDetails(line)).toBe(false);
    expect(lineDetailsOpen(line, [])).toBe(false);
  });

  it('opens when tapped, for that line only', () => {
    expect(lineDetailsOpen(line, [3])).toBe(true);
    expect(lineDetailsOpen(line, [4])).toBe(false);
  });

  it('shows open on a line that has a discount or a description', () => {
    expect(lineDetailsOpen({ ...line, discount_value: '10' }, [])).toBe(true);
    expect(lineDetailsOpen({ ...line, discount_value: '-1' }, [])).toBe(true);
    expect(lineDetailsOpen({ ...line, description: 'Batch B-12' }, [])).toBe(true);
  });

  it('treats a zero or blank discount and a blank note as not in use', () => {
    expect(lineHasDetails({ discount_value: '0', description: '' })).toBe(false);
    expect(lineHasDetails({ discount_value: '0.00', description: '   ' })).toBe(false);
  });
});

describe('placeOfSupplyMode', () => {
  const companyGst = '29ABCDE1234F1ZW';
  const sale = (over: Partial<Parameters<typeof placeOfSupplyMode>[0]> = {}) => placeOfSupplyMode({
    applies: true,
    ledgerId: '7',
    placeOfSupply: '29',
    defaultPlaceOfSupply: '29',
    warning: null,
    changeOpened: false,
    ...over,
  });

  it('is one line once a customer is chosen and the state is their default', () => {
    expect(sale()).toBe('line');
  });

  it('shows nothing before a customer is chosen, or when it does not apply', () => {
    expect(sale({ ledgerId: '' })).toBe('none');
    expect(sale({ applies: false })).toBe('none');
  });

  it('falls back to the full field when the state was changed by hand', () => {
    expect(sale({ placeOfSupply: '27' })).toBe('field');
  });

  it('falls back to the full field when there is a warning', () => {
    expect(sale({ warning: 'This invoice was saved with 27 …' })).toBe('field');
  });

  it('falls back to the full field when no state could be worked out', () => {
    const code = resolvePlaceOfSupply(null, '7', companyGst, '99ABCDE1234F1Z5');
    expect(code).toBe('');
    expect(sale({ placeOfSupply: code, defaultPlaceOfSupply: code })).toBe('field');
  });

  it('shows the full field after Change', () => {
    expect(sale({ changeOpened: true })).toBe('field');
  });

  it("takes a registered buyer's GSTIN state, and the company's own for one without", () => {
    const registered = resolvePlaceOfSupply(null, '7', companyGst, '27AABCM7777K1ZU');
    expect(sale({ placeOfSupply: registered, defaultPlaceOfSupply: registered })).toBe('line');
    const walkIn = resolvePlaceOfSupply(null, '7', companyGst, '');
    expect(walkIn).toBe('29');
    expect(sale({ placeOfSupply: walkIn, defaultPlaceOfSupply: walkIn })).toBe('line');
  });
});

describe('placeOfSupplyLineText', () => {
  it('names the state, its code and the tax heads', () => {
    expect(placeOfSupplyLineText('29', false)).toBe('Karnataka (29) · CGST + SGST');
    expect(placeOfSupplyLineText('27', true)).toBe('Maharashtra (27) · IGST');
  });
});

describe('lineGstLabel', () => {
  it('is the read-only rate from the product', () => {
    expect(lineGstLabel(5)).toBe('GST 5%');
    expect(lineGstLabel(0.25)).toBe('GST 0.25%');
    expect(lineGstLabel(0)).toBe('GST 0%');
    expect(lineGstLabel(Number.NaN)).toBe('GST 0%');
  });
});
