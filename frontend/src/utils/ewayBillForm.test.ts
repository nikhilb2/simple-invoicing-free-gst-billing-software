import { describe, expect, it } from 'vitest';
import { ROAD_MODE, beforeCatalogueWord, catalogueSearchPath, ewayBillPayload, ewayTextProblems, hasNoEnglishLetter, isCatalogueProblem, isItemTextProblem, isServicesOnly, nicText, showTransportDoc } from './ewayBillForm';

const base = {
  transaction_type: '1',
  sub_supply_type: '1',
  transport_mode: ROAD_MODE,
  seller_state_code: '27',
  dispatch_state_code: '',
  buyer_state_code: '29',
  ship_to_state_code: '',
  transport_doc_no: '',
  transport_doc_date: '',
  vehicle_number: 'MH12AB1234',
};

describe('ewayBillPayload (#1220)', () => {
  it('drops a transport document typed under Rail after a switch to Road', () => {
    const form = { ...base, transport_mode: ROAD_MODE, transport_doc_no: 'RR 12/34#', transport_doc_date: '2026-11-30' };
    const payload = ewayBillPayload(form);
    expect(payload.transport_doc_no).toBe('');
    expect(payload.transport_doc_date).toBe('');
    expect(payload.vehicle_number).toBe('MH12AB1234');
    // The form itself keeps the value, so switching back to Rail shows it again.
    expect(form.transport_doc_no).toBe('RR 12/34#');
  });

  it.each(['2', '3', '4'])('sends the transport document for mode %s', (mode) => {
    const payload = ewayBillPayload({ ...base, transport_mode: mode, transport_doc_no: 'RR1234', transport_doc_date: '2026-11-30' });
    expect(payload.transport_doc_no).toBe('RR1234');
    expect(payload.transport_doc_date).toBe('2026-11-30');
  });

  it('still sends the seller and buyer states when the actual-state fields are hidden', () => {
    const payload = ewayBillPayload({ ...base, dispatch_state_code: '07', ship_to_state_code: '09' });
    expect(payload.dispatch_state_code).toBe('27');
    expect(payload.ship_to_state_code).toBe('29');
  });

  it('shows the transport document fields for every mode but Road', () => {
    expect(showTransportDoc({ ...base, transport_mode: ROAD_MODE })).toBe(false);
    expect(showTransportDoc({ ...base, transport_mode: '2' })).toBe(true);
  });
});

describe('ewayTextProblems (#1615)', () => {
  const text = {
    seller_trade_name: 'Mofna Traders',
    seller_address_1: '1 Market Road',
    seller_address_2: '',
    buyer_trade_name: 'शर्मा ट्रेडर्स',
    buyer_address_1: 'मेन रोड, नागपुर 440001',
    buyer_address_2: '',
  };

  it('flags a Hindi buyer name and address with the exact wording', () => {
    const problems = ewayTextProblems(text);
    expect(problems.map(p => p.field)).toEqual(['buyer_trade_name', 'buyer_address_1']);
    expect(problems[0].message).toBe(
      'Buyer name “शर्मा ट्रेडर्स” has no English letters, so the file would leave it empty. ' +
      'Type the name in English letters in Trade Name under Buyer Details. Your customer’s saved name stays as it is.',
    );
    expect(problems[1].message).toBe(
      'Buyer address “मेन रोड, नागपुर 440001” has no English letters, so the file would keep only “, 440001”. ' +
      'Type it in English letters in Address Line 1 under Buyer Details.',
    );
  });

  it('says empty when nothing of an address would be kept', () => {
    const [problem] = ewayTextProblems({ ...text, buyer_trade_name: 'Sharma', buyer_address_1: 'मेन रोड' });
    expect(problem.message).toContain('so the file would leave it empty. Type it in English letters in Address Line 1');
  });

  it('flags the seller too, with the seller wording', () => {
    const problems = ewayTextProblems({ ...text, buyer_trade_name: 'Sharma', buyer_address_1: '', seller_trade_name: 'मोफना', seller_address_2: 'पुणे' });
    expect(problems.map(p => p.message)).toEqual([
      'Your business name “मोफना” has no English letters, so the file would leave it empty. Type the name in English letters in Trade Name under Seller Details.',
      'Your business address “पुणे” has no English letters, so the file would leave it empty. Type it in English letters in Address Line 2 under Seller Details.',
    ]);
  });

  it('clears the moment an English letter is typed', () => {
    expect(ewayTextProblems({ ...text, buyer_trade_name: 'Sharma Traders', buyer_address_1: 'Main Road, नागपुर 440001' })).toEqual([]);
  });

  it('does not flag mixed text, a bare PIN code or an empty line', () => {
    expect(hasNoEnglishLetter('Sharma शर्मा Traders')).toBe(false);
    expect(hasNoEnglishLetter('440001')).toBe(false);
    expect(hasNoEnglishLetter('')).toBe(false);
    expect(hasNoEnglishLetter('शर्मा (ट्रेडर्स):')).toBe(true);
  });

  it('cleans text like the server does', () => {
    expect(nicText('Plot #5, (Rear) Block-B: Ground / Floor & Annex.')).toBe('Plot #5, Rear Block-B Ground / Floor & Annex.');
  });

  it('sends item name and description problems to Catalogue', () => {
    expect(isCatalogueProblem('item_12_name')).toBe(true);
    expect(isCatalogueProblem('item_12_description')).toBe(true);
    expect(isCatalogueProblem('item_12_hsn')).toBe(false);
    expect(isCatalogueProblem('item_12_line_description')).toBe(false);
  });

  it('counts a Hindi line description toward the "Generate JSON is off" reason line', () => {
    expect(isItemTextProblem('item_12_line_description')).toBe(true);
    expect(isItemTextProblem('item_12_name')).toBe(true);
    expect(isItemTextProblem('item_12_description')).toBe(true);
    expect(isItemTextProblem('item_12_hsn')).toBe(false);
  });
});

describe('the Catalogue link in an item message (#1601)', () => {
  it('splits a missing-HSN message at its trailing Catalogue', () => {
    expect(beforeCatalogueWord('Loose Fittings has no HSN code. Add it in Catalogue'))
      .toBe('Loose Fittings has no HSN code. Add it in ');
  });

  it('leaves messages that do not end with the word alone', () => {
    expect(beforeCatalogueWord("Item 'Widget' has HSN/SAC code '12345'. It must be 4, 6 or 8 digits.")).toBeNull();
    // The name/description problems end "Catalogue." and keep their button.
    expect(beforeCatalogueWord('Item "Widget" has no English letters. Change the name in Catalogue.')).toBeNull();
    expect(beforeCatalogueWord('Catalogue is unavailable')).toBeNull();
  });

  it('searches Catalogue by the item name, encoded', () => {
    expect(catalogueSearchPath('Loose Fittings')).toBe('/catalogue?q=Loose%20Fittings');
    expect(catalogueSearchPath('Ravi & Sons #5')).toBe('/catalogue?q=Ravi%20%26%20Sons%20%235');
  });
});

describe('isServicesOnly', () => {
  const servicesOnly = (noun: 'invoice' | 'challan') => ({
    field: `${noun}_items`,
    message: `An E-Way Bill needs at least one item of goods. This ${noun} only has services (SAC codes).`,
  });

  it('is true for a bill or a challan with only services, whatever else is wrong with it', () => {
    expect(isServicesOnly([servicesOnly('invoice')])).toBe(true);
    expect(isServicesOnly([servicesOnly('challan')])).toBe(true);
    expect(isServicesOnly([{ field: 'invoice_number', message: 'Too long' }, servicesOnly('invoice')])).toBe(true);
  });

  it('is false when there are goods, so real problems still show', () => {
    expect(isServicesOnly([])).toBe(false);
    expect(isServicesOnly([{ field: 'item_12_hsn', message: 'Fan has no HSN code. Add it in Catalogue' }])).toBe(false);
  });

  it('is false for too many items, which the server reports on the same field', () => {
    const message = 'This invoice has 251 items. The portal allows at most 250 per E-Way Bill.';
    expect(isServicesOnly([{ field: 'invoice_items', message }])).toBe(false);
  });
});
