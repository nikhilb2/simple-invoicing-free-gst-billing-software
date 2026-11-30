import { describe, expect, it } from 'vitest';
import { createOption, enterAction, labelForValueChange, reachableRows } from './productComboboxCreate';

const base = { query: 'Assam Tea', matchCount: 0, settled: true, canCreate: true };

describe('createOption', () => {
  it('offers to create the typed name when nothing matches', () => {
    expect(createOption(base)).toEqual({ name: 'Assam Tea', label: 'Create product "Assam Tea"' });
  });
  it('trims the name', () => {
    expect(createOption({ ...base, query: '  Assam Tea  ' })?.name).toBe('Assam Tea');
  });
  it('offers nothing for an empty or blank query', () => {
    expect(createOption({ ...base, query: '' })).toBeNull();
    expect(createOption({ ...base, query: '   ' })).toBeNull();
  });
  it('offers nothing while products match', () => {
    expect(createOption({ ...base, matchCount: 2 })).toBeNull();
  });
  it('offers nothing before the search settles', () => {
    expect(createOption({ ...base, settled: false })).toBeNull();
  });
  it('offers nothing when the caller did not opt in', () => {
    expect(createOption({ ...base, canCreate: false })).toBeNull();
  });
});

describe('createOption with a noun', () => {
  it('names a customer or supplier in the label', () => {
    expect(createOption({ ...base, query: 'Ravi', noun: 'customer' })).toEqual({ name: 'Ravi', label: 'Create customer "Ravi"' });
    expect(createOption({ ...base, query: 'Ravi', noun: 'supplier' })?.label).toBe('Create supplier "Ravi"');
  });
});

describe('keyboard on the create option', () => {
  it('lets ArrowDown reach the one create option when nothing matches', () => {
    expect(reachableRows(0, true)).toBe(1);
    expect(reachableRows(0, false)).toBe(0);
    expect(reachableRows(3, false)).toBe(3);
  });
  it('Enter on the highlighted create option creates; with no highlight it does nothing', () => {
    expect(enterAction(0, 0, true)).toBe('create');
    expect(enterAction(-1, 0, true)).toBe('none');
    expect(enterAction(0, 0, false)).toBe('none');
  });
  it('Enter on a match selects it', () => {
    expect(enterAction(1, 3, false)).toBe('select');
  });
});

describe('labelForValueChange', () => {
  const bulb = { name: 'LED Bulb 9W', sku: 'LED-9W' };
  it('shows the selected product', () => {
    expect(labelForValueChange('', '7', bulb)).toBe('LED Bulb 9W (LED-9W)');
  });
  it('clears the old name when the form resets the line', () => {
    expect(labelForValueChange('7', '', undefined)).toBe('');
  });
  it('leaves typed text alone while nothing is selected', () => {
    expect(labelForValueChange('', '', undefined)).toBeNull();
  });
  it('leaves the text alone while a selected product is still loading', () => {
    expect(labelForValueChange('', '7', undefined)).toBeNull();
  });
});
