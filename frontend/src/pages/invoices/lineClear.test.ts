import { describe, expect, it } from 'vitest';
import { isLineItemEmpty, removeOrClearLineItem } from './lineClear';
import { createItem } from './types';

describe('lineClear', () => {
  it('treats a fresh line as empty and detects any entered field', () => {
    const fresh = createItem(1);
    expect(isLineItemEmpty(fresh)).toBe(true);
    expect(isLineItemEmpty({ ...fresh, productId: '42' })).toBe(false);
    expect(isLineItemEmpty({ ...fresh, typedName: 'Soap' })).toBe(false);
    expect(isLineItemEmpty({ ...fresh, quantity: '2' })).toBe(false);
    expect(isLineItemEmpty({ ...fresh, unit_price: '100' })).toBe(false);
    expect(isLineItemEmpty({ ...fresh, discount_value: '5' })).toBe(false);
    expect(isLineItemEmpty({ ...fresh, description: 'Gift wrap' })).toBe(false);
    expect(isLineItemEmpty({ ...fresh, serials: ['SN-1'] })).toBe(false);
  });

  it('replaces a single non-empty line with a fresh item under a new id', () => {
    let next = 10;
    const populated = {
      ...createItem(1, '7', '250'),
      quantity: '3',
      discount_value: '10',
      description: 'Urgent',
      serials: ['S1'],
      typedName: 'Widget',
    };
    const res = removeOrClearLineItem([populated], 1, () => next++);
    expect(res.clearedId).toBe(1);
    expect(res.replacementId).toBe(10);
    expect(res.items).toEqual([createItem(10)]);
  });

  it('leaves a single already-empty line unchanged without allocating a new id', () => {
    let calls = 0;
    const empty = createItem(1);
    const items = [empty];
    const res = removeOrClearLineItem(items, 1, () => {
      calls += 1;
      return 99;
    });
    expect(calls).toBe(0);
    expect(res.items).toBe(items);
    expect(res.clearedId).toBeNull();
    expect(res.replacementId).toBeNull();
  });

  it('removes the requested line when two or more lines exist', () => {
    let calls = 0;
    const first = createItem(1, '7', '100');
    const second = createItem(2, '8', '200');
    const res = removeOrClearLineItem([first, second], 1, () => {
      calls += 1;
      return 99;
    });
    expect(calls).toBe(0);
    expect(res.items).toEqual([second]);
    expect(res.clearedId).toBeNull();
    expect(res.replacementId).toBeNull();
  });
});
