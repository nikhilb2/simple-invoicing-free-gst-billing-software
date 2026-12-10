import { describe, expect, test, vi } from 'vitest';
import {
  LAST_BILL_PLACE_OF_SUPPLY_HINT,
  lastBillPlaceOfSupply,
  lastPlaceOfSupplyLookups,
  looksUpLastPlaceOfSupply,
  showsLastBillHint,
  type LastSaleBill,
  type PlaceOfSupplyChoice,
} from './gstStates';

// Issue #1463: a customer with no GSTIN starts the next sale at the place of supply of their last one.
const SHOP = '27ABCDE1234F1Z0'; // Maharashtra (27), the sample GSTIN
const sale = (place: string | null, extra: Partial<LastSaleBill> = {}): LastSaleBill => ({
  ledger_id: 7, voucher_type: 'sales', status: 'active', place_of_supply: place, ...extra,
});

describe('looksUpLastPlaceOfSupply', () => {
  const base = {
    voucherType: 'sales',
    editing: false,
    companyGst: SHOP,
    ledgerId: '7',
    ledgerGst: '' as string | null | undefined,
    choice: null as PlaceOfSupplyChoice | null,
  };

  test('a new sale to a customer with no GSTIN looks up their last bill', () => {
    expect(looksUpLastPlaceOfSupply(base)).toBe(true);
    expect(looksUpLastPlaceOfSupply({ ...base, ledgerGst: null })).toBe(true);
    expect(looksUpLastPlaceOfSupply({ ...base, ledgerGst: '   ' })).toBe(true);
  });

  test('a customer with a GSTIN keeps the state from the GSTIN', () => {
    expect(looksUpLastPlaceOfSupply({ ...base, ledgerGst: '29AAAAA0000A1Z5' })).toBe(false);
  });

  test('a customer not loaded yet, whose GSTIN is unknown, waits', () => {
    expect(looksUpLastPlaceOfSupply({ ...base, ledgerGst: undefined })).toBe(false);
  });

  test('a new quotation or proforma looks it up too (#1583)', () => {
    expect(looksUpLastPlaceOfSupply({ ...base, voucherType: 'quotation' })).toBe(true);
    expect(looksUpLastPlaceOfSupply({ ...base, voucherType: 'proforma' })).toBe(true);
    expect(looksUpLastPlaceOfSupply({ ...base, voucherType: 'proforma', editing: true })).toBe(false);
    expect(looksUpLastPlaceOfSupply({ ...base, voucherType: 'quotation', ledgerGst: '29AAAAA0000A1Z5' })).toBe(false);
  });

  test('not for a purchase, a receipt or a payment', () => {
    expect(looksUpLastPlaceOfSupply({ ...base, voucherType: 'purchase' })).toBe(false);
    expect(looksUpLastPlaceOfSupply({ ...base, voucherType: 'receipt' })).toBe(false);
    expect(looksUpLastPlaceOfSupply({ ...base, voucherType: 'payment' })).toBe(false);
  });

  test('not for a saved bill opened for editing', () => {
    expect(looksUpLastPlaceOfSupply({ ...base, editing: true })).toBe(false);
  });

  test('not when the shop has no GSTIN', () => {
    expect(looksUpLastPlaceOfSupply({ ...base, companyGst: '' })).toBe(false);
    expect(looksUpLastPlaceOfSupply({ ...base, companyGst: null })).toBe(false);
  });

  test('not with no customer picked', () => {
    expect(looksUpLastPlaceOfSupply({ ...base, ledgerId: '' })).toBe(false);
  });

  test('not when this customer already has a place of supply (hand pick, copy or conversion)', () => {
    expect(looksUpLastPlaceOfSupply({ ...base, choice: { ledgerId: '7', code: '33' } })).toBe(false);
  });

  test('a choice made for another customer does not stop it', () => {
    expect(looksUpLastPlaceOfSupply({ ...base, choice: { ledgerId: '8', code: '33' } })).toBe(true);
  });
});

describe('lastBillPlaceOfSupply', () => {
  test('uses the newest sale (the list is newest first)', () => {
    expect(lastBillPlaceOfSupply([sale('29'), sale('32')], '7', SHOP)).toBe('29');
  });

  test('skips a cancelled bill, a purchase, another customer and a bill with no place of supply', () => {
    const bills = [
      sale('32', { status: 'cancelled' }),
      sale('33', { voucher_type: 'purchase' }),
      sale('09', { ledger_id: 8 }),
      sale(null),
      sale('29'),
    ];
    expect(lastBillPlaceOfSupply(bills, '7', SHOP)).toBe('29');
  });

  test('nothing for a customer with no earlier bill', () => {
    expect(lastBillPlaceOfSupply([], '7', SHOP)).toBe('');
  });

  test("nothing when the last bill was in the shop's own state: the default already is", () => {
    expect(lastBillPlaceOfSupply([sale('27'), sale('29')], '7', SHOP)).toBe('');
  });

  test('nothing for a code that is not a state', () => {
    expect(lastBillPlaceOfSupply([sale('99')], '7', SHOP)).toBe('');
  });
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => { resolve = res; });
  return { promise, resolve };
}

describe('lastPlaceOfSupplyLookups', () => {
  test('applies the last bill state to the customer it was asked for', async () => {
    const lookups = lastPlaceOfSupplyLookups();
    const apply = vi.fn();
    const fetchBills = vi.fn(async () => [sale('29')]);
    await lookups.run({ ledgerId: '7', companyGst: SHOP, fetchBills, currentChoice: () => null, apply });
    expect(fetchBills).toHaveBeenCalledWith('7');
    expect(apply).toHaveBeenCalledWith({ ledgerId: '7', code: '29' });
  });

  test('a late answer does not overwrite a state picked by hand', async () => {
    const lookups = lastPlaceOfSupplyLookups();
    const answer = deferred<LastSaleBill[]>();
    const apply = vi.fn();
    let choice: PlaceOfSupplyChoice | null = null;
    const running = lookups.run({ ledgerId: '7', companyGst: SHOP, fetchBills: () => answer.promise, currentChoice: () => choice, apply });
    // The owner picks Kerala before the server answers.
    lookups.cancel();
    choice = { ledgerId: '7', code: '32' };
    answer.resolve([sale('29')]);
    await running;
    expect(apply).not.toHaveBeenCalled();
  });

  test('a late answer does not overwrite a hand pick even if nothing cancelled it', async () => {
    const lookups = lastPlaceOfSupplyLookups();
    const answer = deferred<LastSaleBill[]>();
    const apply = vi.fn();
    let choice: PlaceOfSupplyChoice | null = null;
    const running = lookups.run({ ledgerId: '7', companyGst: SHOP, fetchBills: () => answer.promise, currentChoice: () => choice, apply });
    choice = { ledgerId: '7', code: '32' };
    answer.resolve([sale('29')]);
    await running;
    expect(apply).not.toHaveBeenCalled();
  });

  test('a late answer for the previous customer does not land on the next one', async () => {
    const lookups = lastPlaceOfSupplyLookups();
    const first = deferred<LastSaleBill[]>();
    const apply = vi.fn();
    const running = lookups.run({ ledgerId: '7', companyGst: SHOP, fetchBills: () => first.promise, currentChoice: () => null, apply });
    // Another customer is picked and asked about; their answer comes first.
    await lookups.run({
      ledgerId: '8', companyGst: SHOP, fetchBills: async () => [sale('33', { ledger_id: 8 })], currentChoice: () => null, apply,
    });
    first.resolve([sale('29')]);
    await running;
    expect(apply).toHaveBeenCalledTimes(1);
    expect(apply).toHaveBeenCalledWith({ ledgerId: '8', code: '33' });
  });

  test('picking away from the customer cancels the lookup', async () => {
    const lookups = lastPlaceOfSupplyLookups();
    const answer = deferred<LastSaleBill[]>();
    const apply = vi.fn();
    const running = lookups.run({ ledgerId: '7', companyGst: SHOP, fetchBills: () => answer.promise, currentChoice: () => null, apply });
    lookups.cancel();
    answer.resolve([sale('29')]);
    await running;
    expect(apply).not.toHaveBeenCalled();
  });

  test("a failed lookup changes nothing and says nothing (today's default stays)", async () => {
    const lookups = lastPlaceOfSupplyLookups();
    const apply = vi.fn();
    await expect(lookups.run({
      ledgerId: '7', companyGst: SHOP, fetchBills: async () => { throw new Error('network'); }, currentChoice: () => null, apply,
    })).resolves.toBeUndefined();
    expect(apply).not.toHaveBeenCalled();
  });

  test('no earlier bill, or one in the shop state: nothing is set', async () => {
    const lookups = lastPlaceOfSupplyLookups();
    const apply = vi.fn();
    await lookups.run({ ledgerId: '7', companyGst: SHOP, fetchBills: async () => [], currentChoice: () => null, apply });
    await lookups.run({ ledgerId: '7', companyGst: SHOP, fetchBills: async () => [sale('27')], currentChoice: () => null, apply });
    expect(apply).not.toHaveBeenCalled();
  });
});

describe('showsLastBillHint', () => {
  const prefill = { ledgerId: '7', code: '29' };

  test('shows while the place of supply is still the one from the last bill', () => {
    expect(showsLastBillHint(prefill, { ledgerId: '7', code: '29' }, '7')).toBe(true);
  });

  test('hides once another state is picked', () => {
    expect(showsLastBillHint(prefill, { ledgerId: '7', code: '32' }, '7')).toBe(false);
  });

  test('hides after a hand pick, which clears the prefill', () => {
    expect(showsLastBillHint(null, { ledgerId: '7', code: '29' }, '7')).toBe(false);
  });

  test('hides for another customer', () => {
    expect(showsLastBillHint(prefill, { ledgerId: '7', code: '29' }, '8')).toBe(false);
    expect(showsLastBillHint(prefill, { ledgerId: '8', code: '29' }, '8')).toBe(false);
  });

  test('has the wording from the spec', () => {
    expect(LAST_BILL_PLACE_OF_SUPPLY_HINT).toBe('Same as your last bill for this customer. Change it if this one is going to another state.');
  });
});
