import { describe, expect, it } from 'vitest';
import { createOption, enterAction, filtersOnFocus, labelForValueChange, productInputLabel, reachableRows } from './productComboboxCreate';

const base = { query: 'Assam Tea', typed: true, canCreate: true };

describe('createOption (#1272: the add row is always there)', () => {
  it('names the typed text', () => {
    expect(createOption(base)).toEqual({ name: 'Assam Tea', label: 'Add new product "Assam Tea"' });
  });
  it('trims the name', () => {
    expect(createOption({ ...base, query: '  Assam Tea  ' })?.name).toBe('Assam Tea');
  });
  it('offers "Add new <noun>" with no name for an empty or blank box', () => {
    expect(createOption({ ...base, query: '' })).toEqual({ name: '', label: 'Add new product' });
    expect(createOption({ ...base, query: '   ' })).toEqual({ name: '', label: 'Add new product' });
  });
  it('never turns a picked record\'s label into the new name when nothing was typed', () => {
    expect(createOption({ ...base, query: 'Basmati Rice 5kg (BR5)', typed: false, noun: 'item' })).toEqual({ name: '', label: 'Add new item' });
  });
  it('is there whatever the search found: the caller no longer passes a match count', () => {
    // Two "Basmati" items match, and "Basmati Rice 10kg" can still be added.
    expect(createOption({ ...base, query: 'Basmati', noun: 'item' })?.label).toBe('Add new item "Basmati"');
  });
  it('offers nothing when the caller did not opt in', () => {
    expect(createOption({ ...base, canCreate: false })).toBeNull();
    expect(createOption({ ...base, query: '', canCreate: false })).toBeNull();
  });
});

describe('createOption with a noun', () => {
  it('names an item, customer or supplier in the label', () => {
    expect(createOption({ ...base, query: 'Basmati', noun: 'item' })?.label).toBe('Add new item "Basmati"');
    expect(createOption({ ...base, query: 'Ravi', noun: 'customer' })).toEqual({ name: 'Ravi', label: 'Add new customer "Ravi"' });
    expect(createOption({ ...base, query: 'Ravi', noun: 'supplier' })?.label).toBe('Add new supplier "Ravi"');
    expect(createOption({ ...base, query: '', noun: 'customer' })?.label).toBe('Add new customer');
  });
});

describe('keyboard with the add row', () => {
  it('ArrowDown reaches every match, then the add row as the last stop', () => {
    expect(reachableRows(2, true)).toBe(3);
    expect(reachableRows(0, true)).toBe(1);
    expect(reachableRows(0, false)).toBe(0);
    expect(reachableRows(3, false)).toBe(3);
  });
  it('the add row sits after the matches: its index is the match count', () => {
    expect(enterAction(2, 2, true)).toBe('create');
    expect(enterAction(0, 0, true)).toBe('create');
    expect(enterAction(0, 0, false)).toBe('none');
  });
  it('Enter on a match selects it, also when the add row is there', () => {
    expect(enterAction(1, 3, false)).toBe('select');
    expect(enterAction(0, 2, true)).toBe('select');
    expect(enterAction(1, 2, true)).toBe('select');
  });
  it('Enter with matches and nothing highlighted never creates', () => {
    expect(enterAction(-1, 2, true)).toBe('none');
    expect(enterAction(-1, 2, true, true)).toBe('none');
  });
  it('Enter with 0 matches and nothing highlighted creates only when the box asks (the item box does, the customer box does not)', () => {
    expect(enterAction(-1, 0, true, true)).toBe('create');
    expect(enterAction(-1, 0, true)).toBe('none');
    expect(enterAction(-1, 0, false, true)).toBe('none');
  });
});

describe('labelForValueChange', () => {
  const bulb = { name: 'LED Bulb 9W', sku: 'LED-9W' };
  it('shows the selected product', () => {
    expect(labelForValueChange('', '7', bulb)).toBe('LED Bulb 9W');
  });
  it('shows the name only: the SKU is not in the box (#1285)', () => {
    expect(productInputLabel(bulb)).toBe('LED Bulb 9W');
    expect(productInputLabel(bulb)).not.toContain('LED-9W');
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

describe('filtersOnFocus (#1297)', () => {
  it('filters the list by typed text the box was left with, also pasted as "Name (SKU)" (#1285)', () => {
    expect(filtersOnFocus('Rice', null)).toBe(true);
    expect(filtersOnFocus('Rice', 'Toor Dal 1kg')).toBe(true);
    // The old label pasted back in is not the box's label any more, so it filters.
    expect(filtersOnFocus('Toor Dal 1kg (TOOR-DAL-1KG)', 'Toor Dal 1kg')).toBe(true);
  });

  it('opens the whole list on an empty box or on the picked item\'s label', () => {
    expect(filtersOnFocus('', null)).toBe(false);
    expect(filtersOnFocus('  ', null)).toBe(false);
    expect(filtersOnFocus('Toor Dal 1kg', 'Toor Dal 1kg')).toBe(false);
  });
});
