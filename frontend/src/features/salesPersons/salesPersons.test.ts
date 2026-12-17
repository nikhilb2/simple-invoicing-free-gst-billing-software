import { describe, expect, it } from 'vitest';
import type { Ledger, SalesPerson } from '../../types/api';
import { LAST_BILL_PLACE_OF_SUPPLY_HINT } from '../../utils/gstStates';
import {
  SALES_PERSON_CONTACT_HINT,
  SALES_PERSON_EMAIL_ERROR,
  SALES_PERSON_PHONE_ERROR,
  canManageSalesPersons,
  contactValue,
  salesPersonContactErrors,
  salesPersonContacts,
  salesPersonEmailError,
  salesPersonPatch,
  salesPersonPhoneError,
  serverContactErrors,
  LAST_BILL_SALES_PERSON_HINT,
  composerSalesPerson,
  composerSalesPersonOptions,
  noSalesPersonsHint,
  duplicateNameError,
  removedSalesPersonIds,
  salesPersonLabel,
  salesPersonPayload,
  showSalesPersonColumn,
  splitSalesPersons,
  withSavedSalesPerson,
} from './salesPersons';

const ravi: SalesPerson = { id: 1, name: 'Ravi', is_active: true };
const sunita: SalesPerson = { id: 2, name: 'Sunita', is_active: true };
const imran: SalesPerson = { id: 3, name: 'Imran', is_active: false };

describe('who may change the list', () => {
  it('is admin and manager, not staff', () => {
    expect(canManageSalesPersons('admin')).toBe(true);
    expect(canManageSalesPersons('manager')).toBe(true);
    expect(canManageSalesPersons('staff')).toBe(false);
    expect(canManageSalesPersons(null)).toBe(false);
  });
});

describe('the composer line when the list is empty', () => {
  it('points admin and manager to Settings, and tells staff to ask the owner', () => {
    expect(noSalesPersonsHint('admin')).toBe('No sales persons yet.');
    expect(noSalesPersonsHint('manager')).toBe('No sales persons yet.');
    expect(noSalesPersonsHint('staff')).toBe('No sales persons yet. Ask the owner to add them.');
    expect(noSalesPersonsHint(null)).toBe('No sales persons yet. Ask the owner to add them.');
  });
});

describe('the Settings list', () => {
  it('puts removed names in their own section, both A–Z as the server sends them', () => {
    expect(splitSalesPersons([imran, ravi, sunita])).toEqual({ active: [ravi, sunita], removed: [imran] });
  });

  it('refuses a name already in the list, in any case, removed ones too', () => {
    expect(duplicateNameError('ravi', [ravi, sunita])).toBe('Ravi is already in your list.');
    expect(duplicateNameError('  RAVI ', [ravi])).toBe('Ravi is already in your list.');
    expect(duplicateNameError('Imran', [ravi, imran])).toBe('Imran is already in your list.');
    expect(duplicateNameError('Ravi Kumar', [ravi])).toBe('');
    expect(duplicateNameError('', [ravi])).toBe('');
  });

  it('lets a rename keep the same name in another case', () => {
    expect(duplicateNameError('RAVI', [ravi, sunita], ravi.id)).toBe('');
    expect(duplicateNameError('sunita', [ravi, sunita], ravi.id)).toBe('Sunita is already in your list.');
  });
});

describe('the composer box', () => {
  it('offers None first, then the active persons, never a removed one', () => {
    expect(composerSalesPersonOptions([ravi, sunita], null)).toEqual([
      { value: '', label: 'None' },
      { value: '1', label: 'Ravi' },
      { value: '2', label: 'Sunita' },
    ]);
    expect(composerSalesPersonOptions([ravi, imran], null).map((o) => o.label)).toEqual(['None', 'Ravi']);
  });

  it('shows only None when there are no persons yet', () => {
    expect(composerSalesPersonOptions([], null)).toEqual([{ value: '', label: 'None' }]);
  });

  it('keeps a removed person picked on the bill being edited, as "(removed)"', () => {
    const options = composerSalesPersonOptions([ravi, sunita], { id: 3, name: 'Imran' });
    expect(options.map((o) => o.label)).toEqual(['None', 'Ravi', 'Sunita', 'Imran (removed)']);
    const box = composerSalesPerson({ picked: '3', customer: undefined, active: [ravi, sunita], kept: { id: 3, name: 'Imran' }, editing: true });
    expect(box.value).toBe('3');
  });

  it('does not repeat an edited bill\'s active person', () => {
    expect(composerSalesPersonOptions([ravi], { id: 1, name: 'Ravi' }).map((o) => o.label)).toEqual(['None', 'Ravi']);
  });

  it('shows the edited bill\'s person by name while the list loads', () => {
    expect(composerSalesPersonOptions(undefined, { id: 1, name: 'Ravi' }).map((o) => o.label)).toEqual(['None', 'Ravi']);
  });
});

/* #1815: until a person or None is chosen on the bill, the box follows the customer. */
describe('what the composer box shows', () => {
  const xyz = { last_sales_person_id: 1 };
  const abc = { last_sales_person_id: 2 };
  const nobody = { last_sales_person_id: null };
  const box = (over: Partial<Parameters<typeof composerSalesPerson>[0]>) => {
    const { value, fromLastBill, known } = composerSalesPerson({
      picked: null, customer: undefined, active: [ravi, sunita], kept: null, editing: false, ...over,
    });
    return { value, fromLastBill, known };
  };

  it('is None with no line before a customer is picked', () => {
    expect(box({})).toEqual({ value: '', fromLastBill: false, known: false });
  });

  it('is the customer\'s person, with the line, and follows a change of customer', () => {
    expect(box({ customer: xyz })).toEqual({ value: '1', fromLastBill: true, known: true });
    expect(box({ customer: abc })).toEqual({ value: '2', fromLastBill: true, known: true });
    expect(box({ customer: nobody })).toEqual({ value: '', fromLastBill: false, known: true });
  });

  it('keeps a person or None chosen by hand when the customer changes, with no line', () => {
    for (const customer of [undefined, xyz, abc, nobody]) {
      expect(box({ picked: '2', customer })).toEqual({ value: '2', fromLastBill: false, known: true });
      expect(box({ picked: '', customer })).toEqual({ value: '', fromLastBill: false, known: true });
    }
  });

  it('does not fill in a removed person', () => {
    expect(box({ customer: { last_sales_person_id: imran.id } })).toEqual({ value: '', fromLastBill: false, known: true });
    // Nor one left on a copied bill.
    expect(box({ picked: String(imran.id), customer: xyz })).toEqual({ value: '', fromLastBill: false, known: true });
  });

  it('stays on None while the customer or the list is not loaded, and says it is not known', () => {
    expect(box({ customer: xyz, active: undefined })).toEqual({ value: '', fromLastBill: false, known: false });
    expect(box({ customer: undefined })).toEqual({ value: '', fromLastBill: false, known: false });
  });

  it('on an edit is always the bill\'s own person, whatever the customer\'s is', () => {
    expect(box({ picked: '2', customer: xyz, editing: true })).toEqual({ value: '2', fromLastBill: false, known: true });
    expect(box({ picked: '', customer: xyz, editing: true })).toEqual({ value: '', fromLastBill: false, known: true });
    expect(box({ picked: '2', active: undefined, kept: { id: 2, name: 'Sunita' }, editing: true }))
      .toEqual({ value: '2', fromLastBill: false, known: true });
  });

  it('says where the person came from in the words the place of supply uses', () => {
    expect(LAST_BILL_SALES_PERSON_HINT).toBe('Same as your last bill for this customer.');
    expect(LAST_BILL_PLACE_OF_SUPPLY_HINT.startsWith(LAST_BILL_SALES_PERSON_HINT)).toBe(true);
  });
});

describe('what the bill sends', () => {
  const shown = (value: string) => ({ value, known: true });

  it('sends the person, or null for None, on a sales bill while the setting is on', () => {
    expect(salesPersonPayload(true, 'sales', shown('2'))).toEqual({ sales_person_id: 2 });
    expect(salesPersonPayload(true, 'sales', shown(''))).toEqual({ sales_person_id: null });
  });

  it('leaves the field out when None only means not loaded, so the customer keeps their person (issue 1815)', () => {
    expect(salesPersonPayload(true, 'sales', { value: '', known: false })).toEqual({});
  });

  it('leaves the field out on purchases and other documents', () => {
    expect(salesPersonPayload(true, 'purchase', shown('2'))).toEqual({});
    expect(salesPersonPayload(true, 'quotation', shown('2'))).toEqual({});
    expect(salesPersonPayload(true, 'proforma', shown('2'))).toEqual({});
  });

  it('leaves the field out while the setting is off, so an old bill keeps its name', () => {
    expect(salesPersonPayload(false, 'sales', shown('2'))).toEqual({});
    expect(salesPersonPayload(false, 'sales', shown(''))).toEqual({});
  });
});

describe('the customers after a bill is saved', () => {
  const ledger = (id: number, last_sales_person_id: number | null) => ({ id, name: `L${id}`, last_sales_person_id }) as Ledger;

  it('takes only the saved customer\'s person from the answer', () => {
    const list = [{ ...ledger(1, 1), balance: 50 }, ledger(2, 2)];
    expect(withSavedSalesPerson(list, { ...ledger(1, 2), name: 'x' })).toEqual([{ ...ledger(1, 2), balance: 50 }, ledger(2, 2)]);
    expect(withSavedSalesPerson(list, ledger(1, null))[0].last_sales_person_id).toBeNull();
    expect(withSavedSalesPerson(list, null)).toBe(list);
  });
});

describe('the Invoice Feed', () => {
  const removed = removedSalesPersonIds([ravi, imran]);

  it('labels a removed person', () => {
    expect([...removed]).toEqual([3]);
    expect(salesPersonLabel({ sales_person_id: 1, sales_person_name: 'Ravi' }, removed)).toBe('Ravi');
    expect(salesPersonLabel({ sales_person_id: 3, sales_person_name: 'Imran' }, removed)).toBe('Imran (removed)');
    expect(salesPersonLabel({ sales_person_id: null, sales_person_name: null }, removed)).toBe('');
  });

  it('shows the column only while the setting is on and a listed bill has a person', () => {
    const named = { sales_person_name: 'Ravi' };
    const none = { sales_person_name: null };
    expect(showSalesPersonColumn(true, [none, named])).toBe(true);
    expect(showSalesPersonColumn(true, [none, none])).toBe(false);
    expect(showSalesPersonColumn(true, [])).toBe(false);
    expect(showSalesPersonColumn(false, [named])).toBe(false);
  });
});

describe('phone and email (#1551)', () => {
  it('uses Naina’s words', () => {
    expect(SALES_PERSON_CONTACT_HINT).toBe('For sharing their sales report on WhatsApp or email.');
    expect(SALES_PERSON_PHONE_ERROR).toBe('Enter a phone number like 98765 43210.');
    expect(SALES_PERSON_EMAIL_ERROR).toBe('Enter an email like ravi@example.com.');
  });

  it('accepts an empty phone and Indian mobile and landline numbers as people write them', () => {
    for (const phone of ['', '   ', '9876543210', '98765 43210', ' +91 98765 43210 ', '+91-98765-43210', '(022) 2345 6789']) {
      expect(salesPersonPhoneError(phone), phone).toBe('');
    }
  });

  it('refuses a phone with letters, other signs or fewer than 10 digits', () => {
    for (const phone of ['98765 4321', '+91 98765', '98765 43210 ext 2', 'call me', '98765.43210', '9'.repeat(21)]) {
      expect(salesPersonPhoneError(phone), phone).toBe(SALES_PERSON_PHONE_ERROR);
    }
  });

  it('accepts an empty email and one with a dotted name after the @', () => {
    for (const email of ['', '  ', 'ravi@gmail.com', ' anita.desai@example.co.in ']) {
      expect(salesPersonEmailError(email), email).toBe('');
    }
  });

  it('refuses an email without one @, something before it and a dotted name after it', () => {
    for (const email of ['ravi@gmail', 'ravi', 'ravi@', '@example.com', 'ravi@@example.com', 'ravi kumar@example.com', 'ravi@gmail.', 'ravi@.com']) {
      expect(salesPersonEmailError(email), email).toBe(SALES_PERSON_EMAIL_ERROR);
    }
  });

  it('checks both at once and saves a trimmed value, or null for an empty field', () => {
    expect(salesPersonContactErrors('98765 43210', 'priya@gmail')).toEqual({ phone: '', email: SALES_PERSON_EMAIL_ERROR });
    expect(contactValue('  98765 43210 ')).toBe('98765 43210');
    expect(contactValue('   ')).toBeNull();
  });

  it('reads a 422 from the server as the field it is about', () => {
    expect(serverContactErrors([{ loc: ['body', 'email'], msg: 'Value error, Enter an email like ravi@example.com.' }])).toEqual({
      phone: '', email: SALES_PERSON_EMAIL_ERROR,
    });
    expect(serverContactErrors([{ loc: ['body', 'phone'] }, { loc: ['body', 'email'] }])).toEqual({
      phone: SALES_PERSON_PHONE_ERROR, email: SALES_PERSON_EMAIL_ERROR,
    });
    expect(serverContactErrors([{ loc: ['body', 'name'] }])).toBeNull();
    expect(serverContactErrors('Ravi is already in your list.')).toBeNull();
  });

  it('lists phone first, then email, and nothing when neither is saved', () => {
    expect(salesPersonContacts({ phone: '98765 43210', email: 'anita@example.com' })).toEqual(['98765 43210', 'anita@example.com']);
    expect(salesPersonContacts({ phone: null, email: 'anita@example.com' })).toEqual(['anita@example.com']);
    expect(salesPersonContacts({ phone: '91234 56789' })).toEqual(['91234 56789']);
    expect(salesPersonContacts({})).toEqual([]);
  });

  it('sends only what an edit changed, comparing all three after trimming', () => {
    const anita: SalesPerson = { id: 9, name: 'Anita', phone: '98765 43210', email: null, is_active: true };
    expect(salesPersonPatch(anita, { name: ' Anita ', phone: '98765 43210 ', email: '  ' })).toEqual({});
    expect(salesPersonPatch(anita, { name: 'Anita', phone: '98765 43210', email: 'anita@example.com' })).toEqual({
      email: 'anita@example.com',
    });
    expect(salesPersonPatch(anita, { name: 'Anita Desai', phone: '', email: '' })).toEqual({ name: 'Anita Desai', phone: null });
    // A person saved before #1551 has neither field.
    expect(salesPersonPatch(ravi, { name: 'Ravi', phone: '', email: '' })).toEqual({});
  });
});
