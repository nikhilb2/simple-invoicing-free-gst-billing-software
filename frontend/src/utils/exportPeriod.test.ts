import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  EXPORT_CHOICE_KEY,
  billCountLine,
  initialExportPeriod,
  monthRange,
  periodLabel,
  quickRange,
  rangeForPeriod,
  readExportChoice,
  screenFiltersHint,
  storeExportChoice,
  weekRange,
} from './exportPeriod';

const FY = { start_date: '2026-04-01', end_date: '2027-03-31' };
// Wednesday 9 December 2026.
const WED = new Date(2026, 11, 9);

describe('weekRange: Monday to Sunday', () => {
  it('runs from the Monday before to the Sunday after a Wednesday', () => {
    expect(weekRange(WED)).toEqual({ from: '2026-12-07', to: '2026-12-13' });
  });

  it('keeps a Monday and a Sunday in their own week', () => {
    expect(weekRange(new Date(2026, 11, 7))).toEqual({ from: '2026-12-07', to: '2026-12-13' });
    expect(weekRange(new Date(2026, 11, 13))).toEqual({ from: '2026-12-07', to: '2026-12-13' });
  });

  it('gives last week as the seven days before', () => {
    expect(weekRange(WED, 1)).toEqual({ from: '2026-11-30', to: '2026-12-06' });
  });

  it('crosses a month and a year end', () => {
    expect(weekRange(new Date(2027, 0, 1))).toEqual({ from: '2026-12-28', to: '2027-01-03' });
    expect(weekRange(new Date(2027, 0, 5), 1)).toEqual({ from: '2026-12-28', to: '2027-01-03' });
  });
});

describe('monthRange', () => {
  it('is the whole calendar month', () => {
    expect(monthRange(WED)).toEqual({ from: '2026-12-01', to: '2026-12-31' });
    expect(monthRange(new Date(2028, 1, 10))).toEqual({ from: '2028-02-01', to: '2028-02-29' });
  });

  it('gives last month across a year end', () => {
    expect(monthRange(new Date(2027, 0, 15), 1)).toEqual({ from: '2026-12-01', to: '2026-12-31' });
    expect(monthRange(WED, 1)).toEqual({ from: '2026-11-01', to: '2026-11-30' });
  });
});

describe('rangeForPeriod', () => {
  it('gives the dates behind each chip', () => {
    expect(rangeForPeriod('this_week', FY, WED)).toEqual({ from: '2026-12-07', to: '2026-12-13' });
    expect(rangeForPeriod('last_week', FY, WED)).toEqual({ from: '2026-11-30', to: '2026-12-06' });
    expect(rangeForPeriod('this_month', FY, WED)).toEqual({ from: '2026-12-01', to: '2026-12-31' });
    expect(rangeForPeriod('last_month', FY, WED)).toEqual({ from: '2026-11-01', to: '2026-11-30' });
  });

  it('uses the active financial year, and has nothing without one', () => {
    expect(rangeForPeriod('this_fy', FY, WED)).toEqual({ from: '2026-04-01', to: '2027-03-31' });
    expect(rangeForPeriod('this_fy', { start_date: '2026-04-01T00:00:00', end_date: '2027-03-31T00:00:00' }, WED))
      .toEqual({ from: '2026-04-01', to: '2027-03-31' });
    expect(rangeForPeriod('this_fy', null, WED)).toBeNull();
  });

  it('has no dates for Custom', () => {
    expect(rangeForPeriod('custom', FY, WED)).toBeNull();
  });
});

describe('quickRange (the Filters panel)', () => {
  it('adds This week and Last week, Monday to Sunday', () => {
    expect(quickRange('this_week', WED)).toEqual({ from: '2026-12-07', to: '2026-12-13' });
    expect(quickRange('last_week', WED)).toEqual({ from: '2026-11-30', to: '2026-12-06' });
  });

  it('keeps the existing ranges', () => {
    expect(quickRange('today', WED)).toEqual({ from: '2026-12-09', to: '2026-12-09' });
    expect(quickRange('this_month', WED)).toEqual({ from: '2026-12-01', to: '2026-12-31' });
    expect(quickRange('prev_month', WED)).toEqual({ from: '2026-11-01', to: '2026-11-30' });
  });
});

describe('initialExportPeriod: starts on the period the list shows', () => {
  it('is This financial year when the list has no dates', () => {
    expect(initialExportPeriod('', '', FY, WED)).toEqual({ key: 'this_fy', from: '2026-04-01', to: '2027-03-31' });
  });

  it('is Custom with empty dates when there are no dates and no financial year', () => {
    expect(initialExportPeriod('', '', null, WED)).toEqual({ key: 'custom', from: '', to: '' });
  });

  it('picks the chip the list dates match', () => {
    expect(initialExportPeriod('2026-12-01', '2026-12-31', FY, WED).key).toBe('this_month');
    expect(initialExportPeriod('2026-11-30', '2026-12-06', FY, WED).key).toBe('last_week');
    expect(initialExportPeriod('2026-04-01', '2027-03-31', FY, WED).key).toBe('this_fy');
  });

  it('is Custom with the list dates when no chip matches, even with one date', () => {
    expect(initialExportPeriod('2026-12-02', '2026-12-05', FY, WED)).toEqual({ key: 'custom', from: '2026-12-02', to: '2026-12-05' });
    expect(initialExportPeriod('2026-12-02', '', FY, WED)).toEqual({ key: 'custom', from: '2026-12-02', to: '' });
  });
});

describe('texts', () => {
  it('writes the period as DD-MM-YYYY', () => {
    expect(periodLabel('2026-12-01', '2026-12-31')).toBe('01-12-2026 to 31-12-2026');
  });

  it('counts bills, one bill in the singular', () => {
    expect(billCountLine(4)).toBe('4 bills in this period');
    expect(billCountLine(1)).toBe('1 bill in this period');
  });

  const base = { search: '', voucherType: 'all' as const, showCancelled: false, productFiltered: false };

  it('says what the screen filters add', () => {
    expect(screenFiltersHint(base)).toBe('Also uses the search and filters on the screen: Sales and purchases, cancelled bills not shown.');
    expect(screenFiltersHint({ ...base, voucherType: 'sales' })).toContain('Sales only, cancelled bills not shown');
    expect(screenFiltersHint({ ...base, voucherType: 'purchase', showCancelled: true })).toContain('Purchases only, cancelled bills included');
    expect(screenFiltersHint({ ...base, search: ' rice ' })).toBe(
      'Also uses the search and filters on the screen: Sales and purchases, cancelled bills not shown, search “rice”.',
    );
    expect(screenFiltersHint({ ...base, productFiltered: true })).toContain('one product');
  });
});

describe('remembered choice', () => {
  afterEach(() => vi.unstubAllGlobals());

  function stubStorage(store: Record<string, string>) {
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (k: string) => store[k] ?? null,
        setItem: (k: string, v: string) => { store[k] = v; },
      },
    });
  }

  it('is Summary (CSV) the first time', () => {
    stubStorage({});
    expect(readExportChoice()).toBe('csv');
  });

  it('remembers the last choice', () => {
    const store: Record<string, string> = {};
    stubStorage(store);
    storeExportChoice('excel');
    expect(store[EXPORT_CHOICE_KEY]).toBe('excel');
    expect(readExportChoice()).toBe('excel');
    storeExportChoice('csv');
    expect(readExportChoice()).toBe('csv');
  });

  it('ignores a stored value it does not know', () => {
    stubStorage({ [EXPORT_CHOICE_KEY]: 'pdf' });
    expect(readExportChoice()).toBe('csv');
  });

  it('survives blocked storage', () => {
    vi.stubGlobal('window', {
      localStorage: {
        getItem: () => { throw new Error('blocked'); },
        setItem: () => { throw new Error('blocked'); },
      },
    });
    expect(readExportChoice()).toBe('csv');
    expect(() => storeExportChoice('excel')).not.toThrow();
  });
});
