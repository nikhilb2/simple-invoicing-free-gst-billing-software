import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FinancialYear } from '../api/financialYears';
import { fyNoticeDismissKey, fyYearEndNotice, readFYNoticeDismissed, writeFYNoticeDismissed } from './fyYearEndNotice';

const fy = (id: number, startYear: number, active = false): FinancialYear => ({
  id,
  label: `${startYear}-${String(startYear + 1).slice(-2)}`,
  start_date: `${startYear}-04-01`,
  end_date: `${startYear + 1}-03-31`,
  is_active: active,
});
const fy2627 = fy(1, 2026, true);
const fy2728 = fy(2, 2027);

describe('fyYearEndNotice: before 1 April (A, B)', () => {
  it('says nothing on 14 March', () => {
    expect(fyYearEndNotice('2027-03-14', [fy2627], fy2627, true)).toBeNull();
    expect(fyYearEndNotice('2027-03-14', [fy2627], fy2627, false)).toBeNull();
  });

  it('asks an admin to start the next year on 15 March (A)', () => {
    expect(fyYearEndNotice('2027-03-15', [fy2627], fy2627, true)).toEqual({
      state: 'A',
      label: '2027-28',
      startYear: 2027,
      title: 'Start FY 2027-28 before 1 April',
      body: 'From 1 April, new bills need the new financial year. Start it now so billing carries on without a break.',
      action: { kind: 'start', text: 'Start FY 2027-28' },
      dismissible: true,
    });
  });

  it('tells staff and managers to ask an admin on 31 March, with no button (B)', () => {
    expect(fyYearEndNotice('2027-03-31', [fy2627], fy2627, false)).toEqual({
      state: 'B',
      label: '2027-28',
      startYear: 2027,
      title: 'Ask your admin to start FY 2027-28 before 1 April',
      body: 'From 1 April, new bills need the new financial year. Only an admin can start it.',
      action: null,
      dismissible: true,
    });
  });

  it('works out the year from today, not a fixed 2027', () => {
    const fy3031 = fy(9, 2030, true);
    expect(fyYearEndNotice('2031-03-20', [fy3031], fy3031, true)?.title).toBe('Start FY 2031-32 before 1 April');
  });

  it('handles a leap year: 29 Feb says nothing, 15 March names the next year', () => {
    const fy2728Active = fy(3, 2027, true);
    expect(fyYearEndNotice('2028-02-29', [fy2728Active], fy2728Active, true)).toBeNull();
    expect(fyYearEndNotice('2028-03-15', [fy2728Active], fy2728Active, true)?.label).toBe('2028-29');
  });

  it('says nothing once the next year exists, even if it is not active', () => {
    expect(fyYearEndNotice('2027-03-15', [fy2627, fy2728], fy2627, true)).toBeNull();
    expect(fyYearEndNotice('2027-03-31', [fy2627, fy2728], fy2627, false)).toBeNull();
  });

  it('says nothing for a company with no financial years, on any date', () => {
    for (const day of ['2027-03-14', '2027-03-15', '2027-03-31', '2027-04-01']) {
      expect(fyYearEndNotice(day, [], null, true)).toBeNull();
    }
  });

  it('says nothing in the middle of a year', () => {
    expect(fyYearEndNotice('2026-10-01', [fy2627], fy2627, true)).toBeNull();
  });
});

describe('fyYearEndNotice: from 1 April (C)', () => {
  it('tells an admin the year is not started, with Start and no dismiss', () => {
    expect(fyYearEndNotice('2027-04-01', [fy2627], fy2627, true)).toEqual({
      state: 'C',
      label: '2027-28',
      startYear: 2027,
      title: "FY 2027-28 isn't started yet",
      body: "Bills dated today can't be saved until it is. Start it to carry on billing.",
      action: { kind: 'start', text: 'Start FY 2027-28' },
      dismissible: false,
    });
  });

  it('tells staff to ask an admin, with no button and no dismiss', () => {
    const notice = fyYearEndNotice('2027-04-01', [fy2627], fy2627, false);
    expect(notice).toMatchObject({
      state: 'C',
      title: "FY 2027-28 isn't started yet",
      body: "Bills dated today can't be saved until an admin starts it. Ask your admin to start FY 2027-28.",
      action: null,
      dismissible: false,
    });
  });

  it('names the year that holds today, months later', () => {
    expect(fyYearEndNotice('2028-06-10', [fy2627], fy2627, true)?.label).toBe('2028-29');
  });

  it('never says "pick a date"', () => {
    for (const isAdmin of [true, false]) {
      const notice = fyYearEndNotice('2027-04-01', [fy2627], fy2627, isAdmin);
      expect(`${notice?.title} ${notice?.body}`).not.toContain('pick a date');
    }
  });

  it('says nothing for a date before the first year', () => {
    expect(fyYearEndNotice('2026-02-01', [fy2627], fy2627, true)).toBeNull();
  });
});

describe('fyYearEndNotice: the year exists but is not active (D)', () => {
  it('offers an admin the switch on 1 April', () => {
    expect(fyYearEndNotice('2027-04-01', [fy2627, fy2728], fy2627, true)).toEqual({
      state: 'D',
      label: '2027-28',
      startYear: 2027,
      title: 'FY 2027-28 is ready. Switch to it now',
      body: 'New bills are dated 1 April or later. Reports and numbering follow the year you switch to.',
      action: { kind: 'switch', text: 'Switch to FY 2027-28', fyId: 2 },
      dismissible: true,
    });
  });

  it('tells staff and managers to ask an admin, with Remind me tomorrow and no button', () => {
    expect(fyYearEndNotice('2027-04-01', [fy2627, fy2728], fy2627, false)).toEqual({
      state: 'D',
      label: '2027-28',
      startYear: 2027,
      title: 'FY 2027-28 is ready. Ask your admin to switch to it',
      body: 'Until then, bills dated 1 April or later show a warning. Only an admin can switch the year.',
      action: null,
      dismissible: true,
    });
  });

  it('takes the year from the data for staff, not a fixed 2027', () => {
    const a = fy(7, 2030, true);
    const b = fy(8, 2031);
    expect(fyYearEndNotice('2031-04-02', [a, b], a, false)?.title).toBe('FY 2031-32 is ready. Ask your admin to switch to it');
  });

  it('says nothing to staff once the new year is active, or before the old one ends', () => {
    const active0 = { ...fy2728, is_active: true };
    expect(fyYearEndNotice('2027-04-01', [{ ...fy2627, is_active: false }, active0], active0, false)).toBeNull();
    expect(fyYearEndNotice('2027-03-20', [fy2627, fy2728], fy2627, false)).toBeNull();
  });

  it('says nothing once the new year is active', () => {
    const active = { ...fy2728, is_active: true };
    expect(fyYearEndNotice('2027-04-01', [{ ...fy2627, is_active: false }, active], active, true)).toBeNull();
  });

  it('says nothing when an older year is active on purpose, before it ends', () => {
    const old = fy(5, 2025, true);
    expect(fyYearEndNotice('2025-10-01', [old, { ...fy2627, is_active: false }], old, true)).toBeNull();
  });
});

describe('Remind me tomorrow storage', () => {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  });
  afterEach(() => store.clear());

  const notice = { state: 'A' as const, label: '2027-28' };

  it('uses the key from the issue, per company, state and year', () => {
    expect(fyNoticeDismissKey('7', notice)).toBe('fy-notice-dismissed:7:A:2027-28');
  });

  it('hides for the rest of the day only, and only in that company', () => {
    writeFYNoticeDismissed('7', notice, '2027-03-15');
    expect(store.get('fy-notice-dismissed:7:A:2027-28')).toBe('2027-03-15');
    expect(readFYNoticeDismissed('7', notice, '2027-03-15')).toBe(true);
    expect(readFYNoticeDismissed('7', notice, '2027-03-16')).toBe(false);
    expect(readFYNoticeDismissed('8', notice, '2027-03-15')).toBe(false);
  });
});
