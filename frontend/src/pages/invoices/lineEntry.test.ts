import { describe, expect, it } from 'vitest';
import { billHasUnsavedWork, lineDroppedOnSave, lineEnterAction, lineEnterField, lineIsBlank, linesToSave } from './lineEntry';
import { createItem } from './types';

describe('Enter in an invoice line (#1219)', () => {
  it('knows the line fields by their ids', () => {
    expect(lineEnterField('invoice-quantity-12')).toBe('quantity');
    expect(lineEnterField('invoice-price-12')).toBe('price');
    expect(lineEnterField('item-disc-value-12')).toBe('discount');
    expect(lineEnterField('item-disc-pct-12')).toBe('other');
    expect(lineEnterField('invoice-line-12-serial-input')).toBe('other');
  });

  it('moves from Qty to Price on the same line', () => {
    expect(lineEnterAction('quantity', 0, 1)).toEqual({ kind: 'focus', field: 'price', index: 0 });
    expect(lineEnterAction('quantity', 1, 3)).toEqual({ kind: 'focus', field: 'price', index: 1 });
  });

  it('adds a line from Price or the discount on the last line', () => {
    expect(lineEnterAction('price', 0, 1)).toEqual({ kind: 'add-line' });
    expect(lineEnterAction('price', 2, 3)).toEqual({ kind: 'add-line' });
    expect(lineEnterAction('discount', 2, 3)).toEqual({ kind: 'add-line' });
  });

  it('goes to the next line\'s item box from Price or the discount on any other line', () => {
    expect(lineEnterAction('price', 0, 3)).toEqual({ kind: 'focus', field: 'product', index: 1 });
    expect(lineEnterAction('discount', 1, 3)).toEqual({ kind: 'focus', field: 'product', index: 2 });
  });

  it('never submits: any other input on a line just stays', () => {
    expect(lineEnterAction('other', 0, 1)).toEqual({ kind: 'stay' });
  });
});

describe('a blank line on save (#1219)', () => {
  const picked = { ...createItem(1, '7', '300') };
  const blank = createItem(2);

  it('is a line with nothing but its starting quantity', () => {
    expect(lineIsBlank(blank)).toBe(true);
    const quantity: typeof blank = { ...blank, quantity: '4' };
    expect(lineIsBlank(quantity)).toBe(true);
    expect(lineIsBlank(picked)).toBe(false);
    expect(lineIsBlank({ ...blank, unit_price: '45' })).toBe(false);
    expect(lineIsBlank({ ...blank, description: 'Gift wrap' })).toBe(false);
    expect(lineIsBlank({ ...blank, discount_value: '5' })).toBe(false);
    expect(lineIsBlank({ ...blank, serials: ['356938035643809'] })).toBe(false);
  });

  it('drops a trailing blank line, and one in the middle', () => {
    expect(linesToSave([picked, blank])).toEqual([picked]);
    const third = createItem(3, '9', '45');
    expect(linesToSave([picked, blank, third])).toEqual([picked, third]);
  });

  it('keeps the lines when all of them are blank, so the missing item is still marked', () => {
    expect(linesToSave([blank])).toEqual([blank]);
    expect(lineDroppedOnSave(blank, [blank])).toBe(false);
  });

  it('makes only a dropped line\'s item box optional', () => {
    expect(lineDroppedOnSave(blank, [picked, blank])).toBe(true);
    expect(lineDroppedOnSave(picked, [picked, blank])).toBe(false);
    // A started line without an item is still an error, not dropped.
    const priced = { ...blank, unit_price: '45' };
    expect(lineDroppedOnSave(priced, [picked, priced])).toBe(false);
  });
});

describe('a name typed in the item box starts the line (#1297)', () => {
  it('is never dropped on save, so its box stays required', () => {
    const typed = { ...createItem(1), typedName: 'Tata Salt 1kg' };
    const picked = { ...createItem(2, '5'), autoFilled: false };
    const started = (line: { typedName?: string }) => Boolean(line.typedName?.trim());
    expect(lineDroppedOnSave(typed, [picked, typed])).toBe(true);
    expect(lineDroppedOnSave(typed, [picked, typed], started)).toBe(false);
  });

  it('makes another blank line droppable', () => {
    const typed = { ...createItem(1), typedName: 'Tata Salt 1kg' };
    const blank = createItem(2);
    const started = (line: { typedName?: string }) => Boolean(line.typedName?.trim());
    expect(lineDroppedOnSave(blank, [typed, blank])).toBe(false);
    expect(lineDroppedOnSave(blank, [typed, blank], started)).toBe(true);
  });
});

describe('a bill that a company switch in another tab would lose (#1313)', () => {
  it('is none for a fresh composer, even with a line the composer filled in itself', () => {
    expect(billHasUnsavedWork('', [createItem(1)])).toBe(false);
    expect(billHasUnsavedWork('', [{ ...createItem(1), productId: '4', unit_price: '50', autoFilled: true }])).toBe(false);
  });

  it('is a bill once a customer is picked', () => {
    expect(billHasUnsavedWork('12', [createItem(1)])).toBe(true);
  });

  it('is a bill once any line is filled in, or has a name typed in its item box', () => {
    // Every edit of a line clears autoFilled.
    expect(billHasUnsavedWork('', [createItem(1), { ...createItem(2), productId: '4', autoFilled: false }])).toBe(true);
    expect(billHasUnsavedWork('', [{ ...createItem(1), unit_price: '45', autoFilled: false }])).toBe(true);
    expect(billHasUnsavedWork('', [{ ...createItem(1), typedName: 'Parle-G' }])).toBe(true);
    expect(billHasUnsavedWork('', [{ ...createItem(1), typedName: '  ' }])).toBe(false);
  });
});
