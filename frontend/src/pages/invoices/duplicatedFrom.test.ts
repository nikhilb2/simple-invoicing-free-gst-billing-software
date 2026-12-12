import { describe, expect, it } from 'vitest';
import { duplicatedFromFields } from './duplicatedFrom';

describe('duplicatedFromFields', () => {
  it('sends the source bill id when the composer was opened by Duplicate', () => {
    expect(duplicatedFromFields(42)).toEqual({ duplicated_from_invoice_id: 42 });
  });

  it('sends nothing for a bill that was not duplicated', () => {
    expect(duplicatedFromFields(null)).toEqual({});
  });

  it('sends nothing for an id that is not a real bill id', () => {
    expect(duplicatedFromFields(Number.NaN)).toEqual({});
    expect(duplicatedFromFields(0)).toEqual({});
  });
});
