import { describe, expect, it } from 'vitest';
import { createItem } from './types';
import { lineRemoval } from './lineRemoval';

describe('lineRemoval', () => {
  const empty = createItem(1);

  it('leaves a new line alone', () => {
    expect(lineRemoval(empty, 1)).toBe('none');
  });

  it('clears any work on the only line', () => {
    for (const fields of [
      { productId: '7' }, { typedName: 'Paper' }, { quantity: '2' }, { unit_price: '0' },
      { discount_value: '5' }, { description: 'Sample' }, { serials: ['ABC'] },
    ]) {
      expect(lineRemoval({ ...empty, ...fields }, 1)).toBe('clear');
    }
  });

  it('removes a line even if it is empty when another line remains', () => {
    expect(lineRemoval(empty, 2)).toBe('remove');
  });
});
