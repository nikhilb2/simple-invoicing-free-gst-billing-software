import { renderToString } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { FinancialYear } from '../api/financialYears';
import FYDateWarning from './FYDateWarning';

const mockFY = vi.hoisted(() => ({ fyList: [] as FinancialYear[], activeFY: null as FinancialYear | null }));
const mockAuth = vi.hoisted(() => ({ isAdmin: false }));
vi.mock('../context/FYContext', () => ({ useFY: () => mockFY }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => mockAuth }));

const fy = (id: number, label: string, start: string, end: string, active: boolean): FinancialYear => ({
  id, label, start_date: start, end_date: end, is_active: active,
});

describe('FYDateWarning', () => {
  it('before the first year, keeps the refusal text with "pick a date"', () => {
    const current = fy(1, '2026-27', '2026-04-01', '2027-03-31', true);
    mockFY.fyList = [current];
    mockFY.activeFY = current;
    mockAuth.isAdmin = true;
    const html = renderToString(<FYDateWarning date="2026-02-01" outcome="The invoice will still be created." />);
    expect(html).toContain('class="field-warning"');
    expect(html).toContain('This date is in FY 2025-26, which isn&#x27;t set up yet.');
    expect(html).toContain('Or pick a date in FY 2026-27.');
    expect(html).not.toContain('will still be created');
    expect(html).not.toContain('<button');
  });

  it('after the last year, gives an admin the Start button and no "pick a date" (issue 1709)', () => {
    const current = fy(1, '2026-27', '2026-04-01', '2027-03-31', true);
    mockFY.fyList = [current];
    mockFY.activeFY = current;
    mockAuth.isAdmin = true;
    const html = renderToString(<FYDateWarning date="2027-04-01" outcome="The invoice will still be created." />);
    expect(html).toContain('class="field-warning field-warning--action"');
    expect(html).toContain('FY 2027-28 isn&#x27;t started yet. Start it to bill this date.');
    expect(html).toContain('class="button button--primary button--small fy-date-warning__start"');
    expect(html).toContain('>Start FY 2027-28</button>');
    expect(html).not.toContain('pick a date');
  });

  it('after the last year, tells staff to ask an admin, with no button', () => {
    const current = fy(1, '2026-27', '2026-04-01', '2027-03-31', true);
    mockFY.fyList = [current];
    mockFY.activeFY = current;
    mockAuth.isAdmin = false;
    const html = renderToString(<FYDateWarning date="2027-04-01" outcome="The invoice will still be created." />);
    expect(html).toContain('FY 2027-28 isn&#x27;t started yet. Ask your admin to start FY 2027-28.');
    expect(html).not.toContain('<button');
    expect(html).not.toContain('pick a date');
  });

  it('names a far-off year by the date and offers it, e.g. 2030', () => {
    const current = fy(1, '2026-27', '2026-04-01', '2027-03-31', true);
    mockFY.fyList = [current];
    mockFY.activeFY = current;
    mockAuth.isAdmin = true;
    const html = renderToString(<FYDateWarning date="2030-06-10" outcome="x" />);
    expect(html).toContain('FY 2030-31 isn&#x27;t started yet.');
    expect(html).toContain('>Start FY 2030-31</button>');
  });

  it('keeps "will still be created" when another year holds the date', () => {
    const current = fy(1, '2026-27', '2026-04-01', '2027-03-31', true);
    mockFY.fyList = [current, fy(2, '2025-26', '2025-04-01', '2026-03-31', false)];
    mockFY.activeFY = current;
    const html = renderToString(<FYDateWarning date="2026-03-31" outcome="The invoice will still be created." />);
    expect(html).toContain('outside the active financial year (2026-27). The invoice will still be created.');
  });

  it('renders nothing when the company has no years', () => {
    mockFY.fyList = [];
    mockFY.activeFY = null;
    expect(renderToString(<FYDateWarning date="2027-04-01" outcome="x" />)).toBe('');
  });
});
