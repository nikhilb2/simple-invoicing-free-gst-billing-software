import { describe, expect, it } from 'vitest';
import type { FinancialYear } from '../api/financialYears';
import { fyDateWarning, indianFyLabel } from './fyDateWarning';

const fy = (label: string, start: string, end: string, active = false): FinancialYear => ({
  id: 1, label, start_date: start, end_date: end, is_active: active,
});
const fy2627 = fy('2026-27', '2026-04-01', '2027-03-31', true);
const fy2526 = fy('2025-26', '2025-04-01', '2026-03-31');
const still = (label: string) => `outside ${label}, still created`;

describe('indianFyLabel', () => {
  it('uses the April-to-March year of the date', () => {
    expect(indianFyLabel('2027-04-01')).toBe('2027-28');
    expect(indianFyLabel('2027-03-31')).toBe('2026-27');
    expect(indianFyLabel('2099-12-31')).toBe('2099-00');
  });
});

const fy2425 = fy('2024-25', '2024-04-01', '2025-03-31');
const text = (note: ReturnType<typeof fyDateWarning>) => note?.text ?? null;

describe('fyDateWarning', () => {
  it('after the last year, tells an admin to start it and offers its starting year (#1709)', () => {
    expect(fyDateWarning('2027-04-01', [fy2627], fy2627, still, true)).toEqual({
      text: "FY 2027-28 isn't started yet. Start it to bill this date.",
      startYear: 2027,
    });
  });

  it('after the last year, tells staff to ask an admin, with no button', () => {
    expect(fyDateWarning('2027-04-01', [fy2627], fy2627, still, false)).toEqual({
      text: "FY 2027-28 isn't started yet. Ask your admin to start FY 2027-28.",
      startYear: null,
    });
  });

  it('never suggests picking an older date for a date after the last year', () => {
    for (const isAdmin of [true, false]) {
      expect(text(fyDateWarning('2027-04-01', [fy2627, fy2526], fy2627, still, isAdmin))).not.toContain('pick a date');
    }
  });

  it('names a far-off year by the date, e.g. 2030', () => {
    expect(fyDateWarning('2030-06-10', [fy2627], fy2627, still, true)).toEqual({
      text: "FY 2030-31 isn't started yet. Start it to bill this date.",
      startYear: 2030,
    });
  });

  it('keeps the old text, with "pick a date", before the first year', () => {
    const inactive = { ...fy2627, is_active: false };
    const note = fyDateWarning('2024-02-10', [fy2526, inactive], null, still, true);
    expect(note).toEqual({
      text: "This date is in FY 2023-24, which isn't set up yet. An admin can add it from the side menu (Financial Year → + New FY). Or pick a date in FY 2026-27.",
      startYear: null,
    });
  });

  it('keeps the old text in a gap between two years', () => {
    expect(text(fyDateWarning('2025-06-01', [fy2425, fy2627], fy2627, still, true))).toBe(
      "This date is in FY 2025-26, which isn't set up yet. An admin can add it from the side menu (Financial Year → + New FY). Or pick a date in FY 2026-27.",
    );
  });

  it('keeps a label that already says FY', () => {
    const named = fy('FY 2026-27', '2026-04-01', '2027-03-31', true);
    expect(text(fyDateWarning('2026-02-01', [named], named, still))).toContain('pick a date in FY 2026-27.');
  });

  it('keeps the "will still be created" text when another year holds the date', () => {
    expect(fyDateWarning('2026-03-31', [fy2627, fy2526], fy2627, still)).toEqual({
      text: 'outside 2026-27, still created',
      startYear: null,
    });
  });

  it('says nothing inside the active year, with an empty date, or with no years', () => {
    expect(fyDateWarning('2026-10-01', [fy2627], fy2627, still)).toBeNull();
    expect(fyDateWarning('', [fy2627], fy2627, still)).toBeNull();
    expect(fyDateWarning('2027-04-01', [], null, still, true)).toBeNull();
  });

  it('accepts a full timestamp', () => {
    expect(text(fyDateWarning('2027-04-01T00:00:00', [fy2627], fy2627, still))).toContain('FY 2027-28');
  });
});
