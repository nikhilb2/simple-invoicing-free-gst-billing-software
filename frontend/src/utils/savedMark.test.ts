import { beforeEach, describe, expect, it } from 'vitest';
import { clearSavedMark, markSaved, takeSavedMark } from './savedMark';

beforeEach(clearSavedMark);

describe('the mark a save leaves for the refresh that follows it (issue 1778)', () => {
  it('is taken once by the failure of the refresh', () => {
    markSaved(1_000);
    expect(takeSavedMark(2_000)).toBe(true);
    expect(takeSavedMark(2_001)).toBe(false);
  });

  it('is not there when nothing was saved', () => {
    expect(takeSavedMark(1_000)).toBe(false);
  });

  it('is gone after a minute, so a later unrelated failure is a plain one', () => {
    markSaved(1_000);
    expect(takeSavedMark(1_000 + 61_000)).toBe(false);
  });

  it('is cleared when a list loads', () => {
    markSaved(1_000);
    clearSavedMark();
    expect(takeSavedMark(1_500)).toBe(false);
  });
});
