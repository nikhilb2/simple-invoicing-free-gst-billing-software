import { describe, expect, it } from 'vitest';
import { reversedRangeMessage } from './dateRange';

describe('reversedRangeMessage', () => {
  it('explains a reversed range with the To date', () => {
    expect(reversedRangeMessage({ fromDate: '2026-12-09', toDate: '2026-12-01' })).toBe(
      '"From" date is after the "To" date. Pick a From date on or before 01-12-2026.',
    );
  });

  it('accepts an equal range', () => {
    expect(reversedRangeMessage({ fromDate: '2026-12-01', toDate: '2026-12-01' })).toBeNull();
  });

  it('accepts a normal range', () => {
    expect(reversedRangeMessage({ fromDate: '2026-04-01', toDate: '2027-03-31' })).toBeNull();
  });

  it('ignores a range with only one end', () => {
    expect(reversedRangeMessage({ fromDate: '2026-12-09' })).toBeNull();
    expect(reversedRangeMessage({ toDate: '2026-12-01' })).toBeNull();
  });
});
