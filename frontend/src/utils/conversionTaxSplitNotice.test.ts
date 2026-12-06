import { describe, expect, test } from 'vitest';
import { conversionTaxSplitNotice, showsServerTaxSplitWarning, type PlaceOfSupplyChoice } from './gstStates';

/* Issue #1463, Naina's review of #1480: a quotation or proforma keeps no place of
   supply, so for a customer with no GSTIN it was CGST + SGST. Converted, the bill
   starts at the state of the customer's last bill, and the box at the top says
   when that changes the tax heads. */
const SHOP = '27ABCDE1234F1Z0'; // Maharashtra (27), the sample GSTIN
const KARNATAKA: PlaceOfSupplyChoice = { ledgerId: '7', code: '29' };
const base = {
  quotationInterstate: false,
  lastBill: KARNATAKA as PlaceOfSupplyChoice | null,
  ledgerId: '7',
  ledgerGst: '' as string | null | undefined,
  placeOfSupply: '29',
  companyGst: SHOP as string | null | undefined,
};

describe('conversionTaxSplitNotice', () => {
  test('a CGST + SGST quotation whose bill starts at Karnataka says so, in the spec wording', () => {
    expect(conversionTaxSplitNotice(base)).toBe(
      'Tax will now be IGST instead of CGST + SGST, because your last bill for this customer went to Karnataka. '
      + 'The tax heads change; the total tax stays the same.',
    );
    expect(conversionTaxSplitNotice({ ...base, ledgerGst: null })).not.toBeNull();
  });

  test('names the state the last bill went to', () => {
    expect(conversionTaxSplitNotice({ ...base, lastBill: { ledgerId: '7', code: '33' }, placeOfSupply: '33' }))
      .toContain('went to Tamil Nadu.');
  });

  test('goes when the place of supply is set back to the shop\'s own state', () => {
    expect(conversionTaxSplitNotice({ ...base, placeOfSupply: '27' })).toBeNull();
  });

  test('stays after another state is picked by hand, until the bill is saved', () => {
    expect(conversionTaxSplitNotice({ ...base, placeOfSupply: '33' })).toContain('Tax will now be IGST instead of CGST + SGST');
  });

  test('says nothing when the heads are the same as the quotation\'s', () => {
    // A quotation written while the customer had a GSTIN in another state was IGST already.
    expect(conversionTaxSplitNotice({ ...base, quotationInterstate: true })).toBeNull();
  });

  test('says nothing without a last bill in another state for this customer', () => {
    expect(conversionTaxSplitNotice({ ...base, lastBill: null, placeOfSupply: '27' })).toBeNull();
    expect(conversionTaxSplitNotice({ ...base, lastBill: null })).toBeNull();
    // Found for another customer, before the ledger was changed.
    expect(conversionTaxSplitNotice({ ...base, ledgerId: '8' })).toBeNull();
    expect(conversionTaxSplitNotice({ ...base, ledgerId: '' })).toBeNull();
  });

  test('says nothing for a customer with a GSTIN, or a shop without one', () => {
    expect(conversionTaxSplitNotice({ ...base, ledgerGst: '29ABCDE1234F1Z0' })).toBeNull();
    expect(conversionTaxSplitNotice({ ...base, companyGst: null })).toBeNull();
    expect(conversionTaxSplitNotice({ ...base, companyGst: '' })).toBeNull();
  });
});

describe('showsServerTaxSplitWarning', () => {
  test('hides tax_split_changed when the bill has the quotation tax heads', () => {
    expect(showsServerTaxSplitWarning('tax_split_changed', true, true)).toBe(false);
    expect(showsServerTaxSplitWarning('tax_split_changed', false, false)).toBe(false);
    expect(showsServerTaxSplitWarning('tax_split_changed', false, undefined)).toBe(false);
  });

  test('keeps it when the bill really has different heads', () => {
    expect(showsServerTaxSplitWarning('tax_split_changed', false, true)).toBe(true);
    expect(showsServerTaxSplitWarning('tax_split_changed', true, false)).toBe(true);
  });

  test('never touches other warnings', () => {
    expect(showsServerTaxSplitWarning('expired', true, true)).toBe(true);
  });
});
