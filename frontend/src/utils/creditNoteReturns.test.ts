import { describe, expect, test } from 'vitest';
import { isFullyReturned, leftToReturn, returnedQuantity, soldReturnedText, withLeftDefaults } from './creditNoteReturns';
import { fullyReturnedMeta } from '../common/invoiceCreditStatus';

/* #1600: the credit note form knows what already came back on each bill line. */

const line = (quantityKey: string, quantity: number, returned?: number, serialLine = false) => ({
  quantityKey,
  serialLine,
  item: { quantity, returned_quantity: returned },
});

describe('leftToReturn', () => {
  test('sold minus returned', () => {
    expect(leftToReturn({ quantity: 3, returned_quantity: 1 })).toBe(2);
    expect(leftToReturn({ quantity: 2, returned_quantity: 2 })).toBe(0);
  });

  test('an older response without the field counts nothing as returned', () => {
    expect(returnedQuantity({ quantity: 3 })).toBe(0);
    expect(leftToReturn({ quantity: 3 })).toBe(3);
  });

  test('fractions round to 3 decimals and never go below 0', () => {
    expect(leftToReturn({ quantity: 2.5, returned_quantity: 1.2 })).toBe(1.3);
    expect(leftToReturn({ quantity: 1, returned_quantity: 0.999 })).toBe(0.001);
    expect(leftToReturn({ quantity: 1, returned_quantity: 2 })).toBe(0);
  });
});

describe('the line meta reads Sold · Returned · Left', () => {
  test('same words every time, even when nothing came back', () => {
    expect(`${soldReturnedText({ quantity: 3, returned_quantity: 1 })}Left 2`).toBe('Sold 3 · Returned 1 · Left 2');
    expect(`${soldReturnedText({ quantity: 3 })}Left 3`).toBe('Sold 3 · Returned 0 · Left 3');
  });
});

describe('isFullyReturned: the bill picker greys a bill with nothing left', () => {
  test('every line at Left 0 is fully returned', () => {
    expect(isFullyReturned({ items: [{ quantity: 2, returned_quantity: 2 }] })).toBe(true);
    expect(isFullyReturned({ items: [{ quantity: 2, returned_quantity: 2 }, { quantity: 1, returned_quantity: 1 }] })).toBe(true);
  });

  test('a partly returned bill, or one line still out, can be picked', () => {
    expect(isFullyReturned({ items: [{ quantity: 3, returned_quantity: 1 }] })).toBe(false);
    expect(isFullyReturned({ items: [{ quantity: 2, returned_quantity: 2 }, { quantity: 3 }] })).toBe(false);
  });

  test('a bill only a discount covered still has every item to return', () => {
    // A discount note leaves returned_quantity at 0, whatever the credit status says.
    expect(isFullyReturned({ items: [{ quantity: 2, returned_quantity: 0 }] })).toBe(false);
  });

  test('the grey Fully returned badge', () => {
    expect(fullyReturnedMeta).toEqual({ label: 'Fully returned', background: '#e2e8f0', color: '#334155' });
  });
});

describe('withLeftDefaults: the quantity starts at what is left', () => {
  test('an untouched line is filled with Left', () => {
    expect(withLeftDefaults({}, [line('1:10', 3, 1), line('1:11', 4)])).toEqual({ '1:10': '2', '1:11': '4' });
  });

  test('a typed or cleared value stays as the user left it', () => {
    expect(withLeftDefaults({ '1:10': '1' }, [line('1:10', 3, 1)])).toEqual({ '1:10': '1' });
    expect(withLeftDefaults({ '1:10': '' }, [line('1:10', 3, 1)])).toEqual({ '1:10': '' });
  });

  test('a line with nothing left gets no quantity, so it is never sent', () => {
    expect(withLeftDefaults({}, [line('1:10', 2, 2), line('1:11', 3, 1)])).toEqual({ '1:11': '2' });
  });

  test('a serial line keeps taking its quantity from the serials ticked', () => {
    expect(withLeftDefaults({}, [line('1:10', 2, 0, true)])).toEqual({});
  });

  test('the same object comes back when nothing changes', () => {
    const quantities = { '1:10': '1' };
    expect(withLeftDefaults(quantities, [line('1:10', 3)])).toBe(quantities);
  });
});
