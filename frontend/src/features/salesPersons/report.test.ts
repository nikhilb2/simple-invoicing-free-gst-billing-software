import { describe, expect, it } from 'vitest';
import {
  reportEmailAttachmentHint,
  reportEmailSubject,
  reportPdfFilename,
  BILL_STATUS_OPTIONS,
  betweenLabel,
  billsTitle,
  buildSalesReportParams,
  canRecordPayments,
  canShareReports,
  defaultSalesRange,
  exportsDisabled,
  filenameFromDisposition,
  financialYearOf,
  isReversedRange,
  noBillsMessage,
  personLabel,
  orderSummaryRows,
  parseSalesReportFilters,
  paymentStatusChip,
  rangeLabel,
  reportShareIntro,
  reportShareLabel,
  reportShareMessage,
  salesPersonFilterOptions,
  salesReportCsvPath,
  salesReportPdfPath,
  salesReportPresets,
  salesReportQueryKeys,
  showPaymentReceived,
  type SalesSummaryRow,
} from './report';

const persons = [
  { id: 3, name: 'Imran', is_active: false },
  { id: 1, name: 'Ravi', is_active: true },
  { id: 2, name: 'Sunita', is_active: true },
];

const zero = { bills: 0, billed: 0, credit_notes: 0, received: 0, tds: 0, balance: 0 };

describe('the Sales person select', () => {
  it('lists All, the active names, removed names marked, then No sales person', () => {
    expect(salesPersonFilterOptions(persons).map((option) => option.label)).toEqual([
      'All sales persons', 'Ravi', 'Sunita', 'Imran (removed)', 'No sales person',
    ]);
    expect(salesPersonFilterOptions(persons).map((option) => option.value)).toEqual(['all', '1', '2', '3', 'none']);
  });
});

describe('range presets', () => {
  it('offers This month, Last month, This quarter and Financial year, in that order', () => {
    const presets = salesReportPresets({ start_date: '2026-04-01', end_date: '2027-03-31' });
    expect(presets.map((preset) => preset.label)).toEqual(['This month', 'Last month', 'This quarter', 'Financial year']);
    expect(presets[3]).toMatchObject({ fromDate: '2026-04-01', toDate: '2027-03-31' });
  });

  it('still offers a financial year when none is set up', () => {
    expect(salesReportPresets(null).map((preset) => preset.key)).toEqual(['month', 'last-month', 'quarter', 'fy']);
    expect(financialYearOf(new Date(2026, 11, 6))).toEqual({ start_date: '2026-04-01', end_date: '2027-03-31' });
    expect(financialYearOf(new Date(2027, 1, 6))).toEqual({ start_date: '2026-04-01', end_date: '2027-03-31' });
  });

  it('defaults to this month', () => {
    expect(defaultSalesRange(new Date(2026, 11, 6))).toEqual({ fromDate: '2026-12-01', toDate: '2026-12-06' });
  });
});

describe('filters in the URL', () => {
  const fallback = { fromDate: '2026-12-01', toDate: '2026-12-06' };

  it('reads ?person=12&from=…&to=…', () => {
    expect(parseSalesReportFilters(new URLSearchParams('person=12&from=2026-11-01&to=2026-11-30'), fallback)).toEqual({
      person: 12,
      range: { fromDate: '2026-11-01', toDate: '2026-11-30' },
      status: 'all',
    });
    expect(parseSalesReportFilters(new URLSearchParams('person=none'), fallback).person).toBe('none');
  });

  it('falls back to All and this month', () => {
    expect(parseSalesReportFilters(new URLSearchParams('person=abc&from=yesterday'), fallback)).toEqual({
      person: 'all',
      range: fallback,
      status: 'all',
    });
  });

  it('reads ?status=paid and ?status=unpaid, and anything else as All', () => {
    expect(parseSalesReportFilters(new URLSearchParams('status=unpaid'), fallback).status).toBe('unpaid');
    expect(parseSalesReportFilters(new URLSearchParams('person=3&status=paid'), fallback).status).toBe('paid');
    expect(parseSalesReportFilters(new URLSearchParams('status=partial'), fallback).status).toBe('all');
    expect(parseSalesReportFilters(new URLSearchParams('status=PAID'), fallback).status).toBe('all');
  });

  it('writes the chip into the address, leaving it out for All', () => {
    const range = { fromDate: '2026-11-01', toDate: '2026-11-30' };
    expect(buildSalesReportParams(12, range, 'unpaid').toString()).toBe('person=12&from=2026-11-01&to=2026-11-30&status=unpaid');
    expect(buildSalesReportParams('all', range, 'paid').toString()).toBe('from=2026-11-01&to=2026-11-30&status=paid');
    expect(buildSalesReportParams('none', range, 'all').toString()).toBe('person=none&from=2026-11-01&to=2026-11-30');
    const back = parseSalesReportFilters(buildSalesReportParams(12, range, 'unpaid'));
    expect(back).toEqual({ person: 12, range, status: 'unpaid' });
  });

  it('keeps the chip in the query keys, so each chip is its own request', () => {
    const range = { fromDate: '2026-11-01', toDate: '2026-11-30' };
    expect(salesReportQueryKeys.summary(range, 'paid')).not.toEqual(salesReportQueryKeys.summary(range, 'unpaid'));
    expect(salesReportQueryKeys.bills(3, range, 'unpaid', 2)).toEqual(['sales-persons', 'invoices', 3, '2026-11-01', '2026-11-30', 'unpaid', 2]);
  });

  it('writes the same shape back, leaving person out for All', () => {
    const range = { fromDate: '2026-11-01', toDate: '2026-11-30' };
    expect(buildSalesReportParams(12, range).toString()).toBe('person=12&from=2026-11-01&to=2026-11-30');
    expect(buildSalesReportParams('none', range).toString()).toBe('person=none&from=2026-11-01&to=2026-11-30');
    expect(buildSalesReportParams('all', range).toString()).toBe('from=2026-11-01&to=2026-11-30');
  });
});

describe('words', () => {
  it('uses the Dashboard words and chips for payment status', () => {
    expect(paymentStatusChip('paid')).toEqual({ label: 'Paid', className: 'status-chip status-chip--success' });
    expect(paymentStatusChip('partial')).toEqual({ label: 'Part paid', className: 'status-chip status-chip--pending' });
    expect(paymentStatusChip('unpaid')).toEqual({ label: 'Unpaid', className: 'status-chip status-chip--error' });
  });

  it('labels the range', () => {
    expect(rangeLabel({ fromDate: '2026-04-01', toDate: '2027-03-31' })).toBe('1 Apr 2026 – 31 Mar 2027');
    expect(betweenLabel({ fromDate: '2026-11-01', toDate: '2026-11-30' })).toBe('1 Nov and 30 Nov');
  });

  it('names the empty state and the title', () => {
    const nov = { fromDate: '2026-11-01', toDate: '2026-11-30' };
    expect(noBillsMessage(1, persons, nov)).toBe('No bills for Ravi between 1 Nov and 30 Nov.');
    expect(billsTitle(1, persons)).toBe('Ravi’s bills');
    expect(noBillsMessage('none', persons, nov)).toBe('Every bill between 1 Nov and 30 Nov has a sales person.');
  });

  it('names the title and the empty state after the chip', () => {
    const dec = { fromDate: '2026-12-01', toDate: '2026-12-07' };
    expect(billsTitle(1, persons, 'unpaid')).toBe('Ravi’s unpaid bills');
    expect(billsTitle(1, persons, 'paid')).toBe('Ravi’s paid bills');
    expect(billsTitle(1, persons, 'all')).toBe('Ravi’s bills');
    expect(billsTitle('none', persons, 'unpaid')).toBe('Unpaid bills with no sales person');
    // Under a chip: Naina's sentence, both dates with the year.
    expect(noBillsMessage(1, persons, dec, 'unpaid')).toBe('No unpaid bills for Ravi between 1 Dec 2026 and 7 Dec 2026.');
    expect(noBillsMessage(1, persons, dec, 'paid')).toBe('No paid bills for Ravi between 1 Dec 2026 and 7 Dec 2026.');
    expect(noBillsMessage('none', persons, dec, 'paid')).toBe('No paid bills with no sales person between 1 Dec 2026 and 7 Dec 2026.');
    expect(noBillsMessage(1, persons, { fromDate: '2025-12-01', toDate: '2026-01-07' }, 'unpaid'))
      .toBe('No unpaid bills for Ravi between 1 Dec 2025 and 7 Jan 2026.');
    // All keeps today's sentence.
    expect(noBillsMessage(1, persons, dec, 'all')).toBe('No bills for Ravi between 1 Dec and 7 Dec.');
  });

  it('offers All, Paid and Unpaid, in that order', () => {
    expect(BILL_STATUS_OPTIONS.map((option) => option.label)).toEqual(['All', 'Paid', 'Unpaid']);
  });

  it('marks a removed person in the label but not in the title', () => {
    const nov = { fromDate: '2026-11-01', toDate: '2026-11-30' };
    const withRemoved = [...persons, { id: 9, name: 'Imran Sheikh', is_active: false }];
    expect(personLabel(9, withRemoved)).toBe('Imran Sheikh (removed)');
    expect(billsTitle(9, withRemoved)).toBe('Imran Sheikh’s bills');
    expect(noBillsMessage(9, withRemoved, nov)).toBe('No bills for Imran Sheikh (removed) between 1 Nov and 30 Nov.');
  });

  it('spots a reversed range', () => {
    expect(isReversedRange({ fromDate: '2026-11-30', toDate: '2026-11-01' })).toBe(true);
    expect(isReversedRange({ fromDate: '2026-11-01', toDate: '2026-11-01' })).toBe(false);
  });

  it('orders the All table: active, removed, then no sales person', () => {
    const rows: SalesSummaryRow[] = [
      { ...zero, sales_person_id: null, name: null, is_active: null },
      { ...zero, sales_person_id: 3, name: 'Imran', is_active: false },
      { ...zero, sales_person_id: 1, name: 'Ravi', is_active: true },
    ];
    expect(orderSummaryRows(rows).map((row) => row.sales_person_id)).toEqual([1, 3, null]);
  });
});

describe('Payment received', () => {
  const unpaid = { payment_status: 'unpaid', balance: 100, ledger_id: 4 };

  it('shows on Unpaid and Part paid bills only', () => {
    expect(showPaymentReceived(unpaid, true)).toBe(true);
    expect(showPaymentReceived({ ...unpaid, payment_status: 'partial' }, true)).toBe(true);
    expect(showPaymentReceived({ ...unpaid, payment_status: 'paid', balance: 0 }, true)).toBe(false);
  });

  it('is shown to every role that can record payments', () => {
    expect(showPaymentReceived(unpaid, false)).toBe(false);
    expect([canRecordPayments('admin'), canRecordPayments('manager'), canRecordPayments('staff')]).toEqual([true, true, true]);
    expect(canRecordPayments(null)).toBe(false);
  });
});

describe('Export CSV and PDF (#1551)', () => {
  it('downloads what is on screen', () => {
    expect(salesReportPdfPath('all')).toBe('/sales-persons/summary/pdf');
    expect(salesReportPdfPath(4)).toBe('/sales-persons/4/invoices/pdf');
    expect(salesReportPdfPath('none')).toBe('/sales-persons/none/invoices/pdf');
    expect(salesReportCsvPath('all')).toBe('/sales-persons/summary/export');
    expect(salesReportCsvPath(4)).toBe('/sales-persons/4/invoices/export');
    expect(salesReportCsvPath('none')).toBe('/sales-persons/none/invoices/export');
  });

  it('takes the server’s file name', () => {
    expect(filenameFromDisposition('attachment; filename="sales_report_ravi_2026-12-01_2026-12-07_unpaid.csv"', 'x.csv'))
      .toBe('sales_report_ravi_2026-12-01_2026-12-07_unpaid.csv');
    expect(filenameFromDisposition('attachment; filename="sales-report-ravi-2026-12-01-to-2026-12-07.pdf"', 'x.pdf'))
      .toBe('sales-report-ravi-2026-12-01-to-2026-12-07.pdf');
    expect(filenameFromDisposition('', 'fallback.csv')).toBe('fallback.csv');
    expect(filenameFromDisposition(undefined, 'fallback.csv')).toBe('fallback.csv');
  });

  it('is off for one person with no bills, never for the summary', () => {
    const empty = { sales_person_id: 1, name: 'Ravi', is_active: true, items: [], total: 0, page: 1, page_size: 50, total_pages: 1, totals: zero };
    expect(exportsDisabled(1, empty)).toBe(true);
    expect(exportsDisabled('none', empty)).toBe(true);
    expect(exportsDisabled(1, { ...empty, total: 3 })).toBe(false);
    expect(exportsDisabled('all', undefined)).toBe(false);
  });
});

describe('sharing a report on WhatsApp (#1551)', () => {
  const range = { fromDate: '2026-12-01', toDate: '2026-12-07' };

  it('is for admin and manager only', () => {
    expect(canShareReports('admin')).toBe(true);
    expect(canShareReports('manager')).toBe(true);
    expect(canShareReports('staff')).toBe(false);
    expect(canShareReports(null)).toBe(false);
    expect(canShareReports(undefined)).toBe(false);
  });

  it('writes the message Naina drew, with the filter and no amount', () => {
    expect(reportShareMessage('Ravi Kumar', 'Sharma Traders', range, 'unpaid')).toBe(
      'Sales report for Ravi Kumar from Sharma Traders\n1 Dec 2026 to 7 Dec 2026, unpaid bills\nOpen it to see each bill and download the PDF:',
    );
    expect(reportShareMessage('Ravi Kumar', 'Sharma Traders', range, 'paid').split('\n')[1]).toBe('1 Dec 2026 to 7 Dec 2026, paid bills');
    expect(reportShareMessage('Ravi Kumar', 'Sharma Traders', range, 'all').split('\n')[1]).toBe('1 Dec 2026 to 7 Dec 2026');
    expect(reportShareMessage('Ravi Kumar', 'Sharma Traders', range, 'unpaid')).not.toMatch(/₹|Rs/);
  });

  it('leaves out the business when the company has no name', () => {
    expect(reportShareMessage('Ravi Kumar', '  ', range, 'all').split('\n')[0]).toBe('Sales report for Ravi Kumar');
    expect(reportShareMessage('Ravi Kumar', null, range, 'all').split('\n')[0]).toBe('Sales report for Ravi Kumar');
  });

  it('names the person, dates and filter in the dialog', () => {
    expect(reportShareLabel('Ravi Kumar')).toBe('Sales report: Ravi Kumar');
    expect(reportShareIntro('Ravi Kumar', range, 'unpaid')).toBe(
      'Anyone with this link can view this report, with no sign-in. It shows Ravi Kumar’s unpaid bills from 1 Dec 2026 to 7 Dec 2026, with current figures. Another date range or filter makes a new link. Revoke it here to stop it working.',
    );
    expect(reportShareIntro('Ravi Kumar', range, 'all')).toContain('Ravi Kumar’s bills from');
    expect(reportShareIntro('Ravi Kumar', range, 'paid')).toContain('Ravi Kumar’s paid bills from');
  });
});

describe('emailing a report (#1551)', () => {
  const range = { fromDate: '2026-12-01', toDate: '2026-12-07' };

  it('fills the subject with the business, the dates and the filter (no bracket for All)', () => {
    expect(reportEmailSubject('Sharma Traders', range, 'unpaid')).toBe(
      'Sales report from Sharma Traders: 1 Dec 2026 to 7 Dec 2026 (unpaid bills)',
    );
    expect(reportEmailSubject(' Sharma  Traders ', range, 'paid')).toBe(
      'Sales report from Sharma Traders: 1 Dec 2026 to 7 Dec 2026 (paid bills)',
    );
    expect(reportEmailSubject('Sharma Traders', range, 'all')).toBe('Sales report from Sharma Traders: 1 Dec 2026 to 7 Dec 2026');
    expect(reportEmailSubject(undefined, range, 'all')).toBe('Sales report: 1 Dec 2026 to 7 Dec 2026');
  });

  it('names the attached PDF as Export PDF does', () => {
    expect(reportPdfFilename('Ravi Kumar', range, 'unpaid')).toBe('sales-report-ravi-kumar-2026-12-01-to-2026-12-07-unpaid.pdf');
    expect(reportPdfFilename('Ravi Kumar', range, 'all')).toBe('sales-report-ravi-kumar-2026-12-01-to-2026-12-07.pdf');
    expect(reportPdfFilename('  A.K. Singh & Sons ', range, 'paid')).toBe('sales-report-a-k-singh-sons-2026-12-01-to-2026-12-07-paid.pdf');
    expect(reportPdfFilename('रवि', range, 'all')).toBe('sales-report-sales-person-2026-12-01-to-2026-12-07.pdf');
  });

  it('says which PDF is attached', () => {
    expect(reportEmailAttachmentHint('x.pdf')).toBe('The PDF (x.pdf) is attached.');
  });
});
