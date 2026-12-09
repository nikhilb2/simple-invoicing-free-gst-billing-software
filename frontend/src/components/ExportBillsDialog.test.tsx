import { describe, expect, it, vi } from 'vitest';
import { renderToString } from 'react-dom/server';
import { ExportBillsForm, type ExportBillsFormProps } from './ExportBillsDialog';
import { runExport } from '../features/invoices/exportRun';
import { EXPORT_FAILED, exportFiltersFor } from '../utils/exportPeriod';

const noop = () => {};
const props: ExportBillsFormProps = {
  choice: 'excel',
  period: { key: 'this_fy', from: '2026-04-01', to: '2027-03-31' },
  count: 4,
  busy: false,
  error: '',
  hint: 'Also uses the search and filters on the screen: Sales and purchases, cancelled bills not shown.',
  onChoice: noop,
  onPeriod: noop,
  onDates: noop,
  onDownload: noop,
  onClose: noop,
};
const render = (over: Partial<ExportBillsFormProps> = {}) => renderToString(<ExportBillsForm {...props} {...over} />);

describe('ExportBillsForm', () => {
  it('is an Export bills dialog with the Invoices eyebrow and a close button', () => {
    const html = render();
    expect(html).toContain('role="dialog"');
    expect(html).toContain('>Invoices</p>');
    expect(html).toContain('>Export bills</h2>');
    expect(html).toContain('aria-label="Close export bills"');
  });

  it('offers the two choices with their hints, in order', () => {
    const html = render();
    expect(html.indexOf('Summary (CSV)')).toBeGreaterThan(-1);
    expect(html.indexOf('Summary (CSV)')).toBeLessThan(html.indexOf('Full invoice details (Excel)'));
    expect(html).toContain('One row per bill. The same file as before.');
    expect(html).toContain('One row per item, with HSN, GST and totals. Sales, purchases and credit notes on separate sheets.');
  });

  it('checks the chosen card', () => {
    const radios = [...render({ choice: 'csv' }).matchAll(/<input[^>]*type="radio"[^>]*>/g)].map((m) => m[0]);
    expect(radios).toHaveLength(2);
    expect(radios[0]).toContain('checked');
    expect(radios[1]).not.toContain('checked');
    const excel = [...render({ choice: 'excel' }).matchAll(/<input[^>]*type="radio"[^>]*>/g)].map((m) => m[0]);
    expect(excel[1]).toContain('checked');
  });

  it('lists the six period chips in order, the chosen one pressed', () => {
    const html = render();
    const chips = [...html.matchAll(/<button[^>]*class="scope-preset scope-preset--tap( scope-preset--on)?"[^>]*aria-pressed="(true|false)"[^>]*>([^<]+)<\/button>/g)];
    expect(chips.map((m) => m[3])).toEqual(['This week', 'Last week', 'This month', 'Last month', 'This financial year', 'Custom']);
    expect(chips.filter((m) => m[2] === 'true').map((m) => m[3])).toEqual(['This financial year']);
  });

  it('shows the dates and the count line under the chips', () => {
    const html = render();
    expect(html).toContain('01-04-2026 to 31-03-2027');
    expect(html).toContain('4 bills in this period');
    expect(html).toContain(props.hint);
    expect(html).not.toContain('From date');
  });

  it('says 1 bill for one', () => {
    expect(render({ count: 1 })).toContain('1 bill in this period');
  });

  it('shows the two date fields for Custom instead of the dates line', () => {
    const html = render({ period: { key: 'custom', from: '2026-12-01', to: '2026-12-07' } });
    expect(html).toContain('From date');
    expect(html).toContain('To date');
    expect(html).toContain('value="2026-12-01"');
    expect(html).not.toContain('01-12-2026 to 07-12-2026');
  });

  it('names the download button after the choice', () => {
    expect(render({ choice: 'excel' })).toContain('Download Excel');
    expect(render({ choice: 'csv' })).toContain('Download CSV');
  });

  it('says so when no bills match, and turns the download off', () => {
    const html = render({ count: 0 });
    expect(html).toContain('No bills in this period.');
    expect(html).toContain('Nothing will download. Pick another period, or clear the search and filters on the screen.');
    expect(html).not.toContain('bills in this period<');
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>(<svg.*?<\/svg>)?Download Excel<\/button>/);
  });

  it('keeps the download on while the count is still coming', () => {
    const html = render({ count: null });
    expect(html).not.toContain('No bills');
    expect(html).not.toMatch(/<button[^>]*disabled=""[^>]*>(<svg.*?<\/svg>)?Download Excel<\/button>/);
  });

  it('turns the download off for a From date after the To date', () => {
    const html = render({ period: { key: 'custom', from: '2026-12-08', to: '2026-12-01' }, count: null });
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>(<svg.*?<\/svg>)?Download Excel<\/button>/);
  });

  it('says Preparing… while busy, and holds Cancel and the close button', () => {
    const html = render({ busy: true });
    expect(html).toMatch(/<button[^>]*is-busy[^>]*disabled=""[^>]*>Preparing…<\/button>/);
    expect(html).not.toContain('Download Excel');
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Cancel<\/button>/);
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*aria-label="Close export bills"/);
  });

  it('shows the failure above the buttons and keeps the dialog usable', () => {
    const html = render({ error: EXPORT_FAILED });
    expect(html).toContain('Couldn’t download the file. Check your internet and try again.');
    expect(html.indexOf(EXPORT_FAILED)).toBeLessThan(html.indexOf('Download Excel'));
    expect(html).not.toMatch(/<button[^>]*is-busy/);
  });

  it('has Cancel and the close button enabled when idle', () => {
    const html = render();
    expect(html).not.toMatch(/<button[^>]*disabled=""[^>]*>Cancel<\/button>/);
  });
});

describe('runExport', () => {
  const filters = { search: '', showCancelled: false, dateFrom: '2026-12-01', dateTo: '2026-12-31' };

  it('downloads the Excel file and says so', async () => {
    const deps = { csv: vi.fn(), xlsx: vi.fn().mockResolvedValue(undefined) };
    await expect(runExport('excel', filters, deps)).resolves.toBe('Invoice details downloaded.');
    expect(deps.xlsx).toHaveBeenCalledWith(filters);
    expect(deps.csv).not.toHaveBeenCalled();
  });

  it('downloads the CSV with today\'s toast text', async () => {
    const deps = { csv: vi.fn().mockResolvedValue(undefined), xlsx: vi.fn() };
    await expect(runExport('csv', filters, deps)).resolves.toBe('Invoice CSV downloaded.');
    expect(deps.csv).toHaveBeenCalledWith(filters);
    expect(deps.xlsx).not.toHaveBeenCalled();
  });

  it('fails when the download fails, so the dialog can stay open', async () => {
    const deps = { csv: vi.fn(), xlsx: vi.fn().mockRejectedValue(new Error('Network Error')) };
    await expect(runExport('excel', filters, deps)).rejects.toThrow('Network Error');
  });
});

describe('exportFiltersFor', () => {
  const screen = { search: 'abc', showCancelled: false, financialYearId: 7, dateFrom: '2026-04-01', dateTo: '2027-03-31' };

  it('drops the financial year for a range outside the active one, so the count and file use only the dates', () => {
    const out = exportFiltersFor(screen, { key: 'custom', from: '2025-05-01', to: '2025-05-31' });
    expect(out.financialYearId).toBeUndefined();
    expect(out.dateFrom).toBe('2025-05-01');
    expect(out.dateTo).toBe('2025-05-31');
    expect(out.search).toBe('abc');
  });

  it('drops it for Last month in April too', () => {
    expect(exportFiltersFor(screen, { key: 'last_month', from: '2027-03-01', to: '2027-03-31' }).financialYearId).toBeUndefined();
  });

  it('keeps it when the period has no dates', () => {
    expect(exportFiltersFor(screen, { key: 'custom', from: '', to: '' }).financialYearId).toBe(7);
  });
});
