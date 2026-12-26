import { describe, expect, test } from 'vitest';
import { NEW_MADE_IN_HOUSE_PARAM, wantsNewMadeInHouse } from './newProductLink';

describe('wantsNewMadeInHouse', () => {
  test('matches ?new=made-in-house', () => {
    expect(wantsNewMadeInHouse(new URLSearchParams(`new=${NEW_MADE_IN_HOUSE_PARAM}`))).toBe(true);
    expect(wantsNewMadeInHouse(new URLSearchParams('view=low&new=made-in-house&q=dal'))).toBe(true);
  });

  test('ignores missing, empty, or unrelated values', () => {
    expect(wantsNewMadeInHouse(new URLSearchParams(''))).toBe(false);
    expect(wantsNewMadeInHouse(new URLSearchParams('new='))).toBe(false);
    expect(wantsNewMadeInHouse(new URLSearchParams('new=service'))).toBe(false);
    expect(wantsNewMadeInHouse(new URLSearchParams('new=made-in-house-extra'))).toBe(false);
    expect(wantsNewMadeInHouse(new URLSearchParams('view=all'))).toBe(false);
  });
});
