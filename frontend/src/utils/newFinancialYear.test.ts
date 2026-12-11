import { describe, expect, it } from 'vitest';
import {
  allowedNewFyStartYears,
  checkNewFyStartYear,
  fyDateRangeText,
  fyLabel,
} from './newFinancialYear';

const december2026 = new Date(2026, 11, 11);
const onlyMessage =
  'Only 2025-26 or 2027-28 can be added. A new year goes right after your last year or right before your first.';

describe('fyLabel and fyDateRangeText', () => {
  it('builds the label and the day-first date range', () => {
    expect(fyLabel(2027)).toBe('2027-28');
    expect(fyLabel(2099)).toBe('2099-00');
    expect(fyDateRangeText(2027)).toBe('1 Apr 2027 – 31 Mar 2028');
  });
});

describe('allowedNewFyStartYears', () => {
  it('allows the year before the earliest and the year after the latest', () => {
    expect(allowedNewFyStartYears([2026], december2026)).toEqual([2025, 2027]);
    expect(allowedNewFyStartYears([2027, 2025, 2026], december2026)).toEqual([2024, 2028]);
  });

  it('allows last, this and next year when the company has no year yet', () => {
    expect(allowedNewFyStartYears([], december2026)).toEqual([2025, 2026, 2027]);
    // January to March still belongs to the year that started last April.
    expect(allowedNewFyStartYears([], new Date(2027, 1, 15))).toEqual([2025, 2026, 2027]);
    expect(allowedNewFyStartYears([], new Date(2027, 3, 1))).toEqual([2026, 2027, 2028]);
  });
});

describe('checkNewFyStartYear', () => {
  it('accepts the years right next to the existing ones', () => {
    expect(checkNewFyStartYear('2027', [2026], december2026)).toEqual({ ok: true, startYear: 2027 });
    expect(checkNewFyStartYear('2025', [2026], december2026)).toEqual({ ok: true, startYear: 2025 });
  });

  it('refuses far-away and gap-leaving years with the only-these message', () => {
    for (const typed of ['2072', '2062', '2028', '2024', '2002']) {
      expect(checkNewFyStartYear(typed, [2026], december2026)).toEqual({ ok: false, error: onlyMessage });
    }
  });

  it('builds the message labels from the real earliest and latest years', () => {
    expect(checkNewFyStartYear('2030', [2024, 2025, 2026], december2026)).toEqual({
      ok: false,
      error:
        'Only 2023-24 or 2027-28 can be added. A new year goes right after your last year or right before your first.',
    });
  });

  it('reports an existing year first', () => {
    expect(checkNewFyStartYear('2026', [2026], december2026)).toEqual({
      ok: false,
      error: 'Financial year 2026-27 already exists.',
    });
  });

  it('asks for a 4-digit year when the field is empty, short or not a number', () => {
    for (const typed of ['', '20', 'abc', '20277', '2027.5']) {
      expect(checkNewFyStartYear(typed, [2026], december2026)).toEqual({
        ok: false,
        error: 'Enter a 4-digit starting year, like 2027.',
      });
    }
  });

  it('with no existing year, accepts only last, this and next year', () => {
    for (const typed of ['2025', '2026', '2027']) {
      expect(checkNewFyStartYear(typed, [], december2026).ok).toBe(true);
    }
    expect(checkNewFyStartYear('2072', [], december2026)).toEqual({
      ok: false,
      error:
        'Only 2025-26, 2026-27 or 2027-28 can be added. A new year must be last year, this year or next year.',
    });
  });
});
