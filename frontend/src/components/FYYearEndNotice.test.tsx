import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FinancialYear } from '../api/financialYears';
import FYYearEndNotice from './FYYearEndNotice';

const mockFY = vi.hoisted(() => ({
  fyList: [] as FinancialYear[],
  activeFY: null as FinancialYear | null,
  switchFY: async () => undefined,
}));
const mockAuth = vi.hoisted(() => ({ isAdmin: true, profileLoaded: true }));
const mockCompany = vi.hoisted(() => ({ id: '7' as string | null }));
vi.mock('../context/FYContext', () => ({ useFY: () => mockFY }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => mockAuth }));
vi.mock('../utils/getStarted', () => ({ activeCompanyId: () => mockCompany.id }));

const store = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
});

const fy2627: FinancialYear = { id: 1, label: '2026-27', start_date: '2026-04-01', end_date: '2027-03-31', is_active: true };
const fy2728: FinancialYear = { id: 2, label: '2027-28', start_date: '2027-04-01', end_date: '2028-03-31', is_active: false };

/** 11:30 in India on that day. */
function setToday(day: string) {
  vi.setSystemTime(new Date(`${day}T06:00:00Z`));
}

function render(): string {
  return renderToString(<FYYearEndNotice />);
}

describe('FYYearEndNotice on the dashboard', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mockFY.fyList = [fy2627];
    mockFY.activeFY = fy2627;
    mockAuth.isAdmin = true;
    mockAuth.profileLoaded = true;
    mockCompany.id = '7';
  });
  afterEach(() => {
    vi.useRealTimers();
    store.clear();
  });

  it('shows nothing on 14 March', () => {
    setToday('2027-03-14');
    expect(render()).toBe('');
  });

  it('shows box A to an admin on 15 March, with Start and Remind me tomorrow', () => {
    setToday('2027-03-15');
    const html = render();
    expect(html).toContain('role="region"');
    expect(html).toContain('aria-label="Financial year"');
    expect(html).toContain('data-state="A"');
    expect(html).toContain('<h2 class="fy-notice__title">Start FY 2027-28 before 1 April</h2>');
    expect(html).toContain('class="button button--primary fy-notice__button"');
    expect(html).toContain('>Start FY 2027-28</button>');
    expect(html).toContain('Remind me tomorrow');
    expect(html).not.toContain('fy-notice--danger');
  });

  it('shows box B to staff on 31 March, with no Start or Create', () => {
    setToday('2027-03-31');
    mockAuth.isAdmin = false;
    const html = render();
    expect(html).toContain('data-state="B"');
    expect(html).toContain('Ask your admin to start FY 2027-28 before 1 April');
    expect(html).not.toContain('fy-notice__button');
    expect(html).not.toContain('>Start');
    expect(html).not.toContain('Create');
    expect(html).toContain('Remind me tomorrow');
  });

  it('stays hidden for the rest of the day after Remind me tomorrow, in that company only', () => {
    setToday('2027-03-15');
    store.set('fy-notice-dismissed:7:A:2027-28', '2027-03-15');
    expect(render()).toBe('');

    mockCompany.id = '8';
    expect(render()).toContain('data-state="A"');

    mockCompany.id = '7';
    setToday('2027-03-16');
    expect(render()).toContain('data-state="A"');
  });

  it('shows nothing when 2027-28 already exists, or the company has no years', () => {
    setToday('2027-03-15');
    mockFY.fyList = [fy2627, fy2728];
    expect(render()).toBe('');
    mockFY.fyList = [];
    mockFY.activeFY = null;
    for (const day of ['2027-03-15', '2027-03-31', '2027-04-01']) {
      setToday(day);
      expect(render()).toBe('');
    }
  });

  it('shows the red box C on 1 April with Start and no dismiss, even after a dismiss earlier', () => {
    setToday('2027-04-01');
    store.set('fy-notice-dismissed:7:C:2027-28', '2027-04-01');
    const html = render();
    expect(html).toContain('data-state="C"');
    expect(html).toContain('fy-notice fy-notice--danger');
    expect(html).toContain('FY 2027-28 isn&#x27;t started yet');
    expect(html).toContain('>Start FY 2027-28</button>');
    expect(html).not.toContain('Remind me tomorrow');
    expect(html).not.toContain('pick a date');
  });

  it('shows staff box C on 1 April with no button and no dismiss', () => {
    setToday('2027-04-01');
    mockAuth.isAdmin = false;
    const html = render();
    expect(html).toContain('data-state="C"');
    expect(html).toContain('Ask your admin to start FY 2027-28.');
    expect(html).not.toContain('<button');
  });

  it('offers an admin the switch (D) once 2027-28 exists but is not active', () => {
    setToday('2027-04-01');
    mockFY.fyList = [fy2627, fy2728];
    const html = render();
    expect(html).toContain('data-state="D"');
    expect(html).toContain('>Switch to FY 2027-28</button>');
    expect(html).toContain('Remind me tomorrow');
  });

  it('tells staff to ask an admin (D), with Remind me tomorrow and no button', () => {
    setToday('2027-04-01');
    mockAuth.isAdmin = false;
    mockFY.fyList = [fy2627, fy2728];
    const html = render();
    expect(html).toContain('data-state="D"');
    expect(html).toContain('FY 2027-28 is ready. Ask your admin to switch to it');
    expect(html).toContain('Remind me tomorrow');
    expect(html).not.toContain('Switch to FY');
    expect(html).not.toContain('button--primary');
  });

  it('shows nothing until the profile has loaded', () => {
    setToday('2027-03-15');
    mockAuth.profileLoaded = false;
    expect(render()).toBe('');
  });
});
