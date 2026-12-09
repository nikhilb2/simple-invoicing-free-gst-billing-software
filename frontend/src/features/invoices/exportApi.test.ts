import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const get = vi.fn();
vi.mock('../../api/client', () => ({ default: { get: (...args: unknown[]) => get(...args) } }));

import { exportInvoiceItemsXlsx, exportInvoicesCsv, fetchInvoiceCount, INVOICE_ITEMS_FALLBACK_NAME } from './api';

const filters = {
  search: 'rice',
  showCancelled: false,
  financialYearId: 3,
  voucherType: 'sales' as const,
  dateFrom: '2026-12-01',
  dateTo: '2026-12-31',
};

let saved: string[];

beforeEach(() => {
  get.mockReset();
  saved = [];
  vi.stubGlobal('window', { URL: { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} } });
  vi.stubGlobal('document', {
    createElement: () => ({ set download(name: string) { saved.push(name); }, click: () => {} }),
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('exportInvoiceItemsXlsx', () => {
  it('asks export-items with the list filters and the dialog period, and saves under the server name', async () => {
    get.mockResolvedValue({
      data: new Blob(['x']),
      headers: { 'content-disposition': 'attachment; filename="invoice-items_kumar-traders_2026-12-01_2026-12-31.xlsx"' },
    });
    await exportInvoiceItemsXlsx(filters);
    expect(get).toHaveBeenCalledWith('/invoices/export-items', {
      params: {
        search: 'rice',
        show_cancelled: false,
        financial_year_id: 3,
        voucher_type: 'sales',
        date_from: '2026-12-01',
        date_to: '2026-12-31',
      },
      responseType: 'blob',
    });
    expect(saved).toEqual(['invoice-items_kumar-traders_2026-12-01_2026-12-31.xlsx']);
  });

  it('falls back to invoice-items.xlsx without a header', async () => {
    get.mockResolvedValue({ data: new Blob(['x']), headers: {} });
    await exportInvoiceItemsXlsx(filters);
    expect(saved).toEqual([INVOICE_ITEMS_FALLBACK_NAME]);
    expect(INVOICE_ITEMS_FALLBACK_NAME).toBe('invoice-items.xlsx');
  });

  it('lets a failed request through to the dialog', async () => {
    get.mockRejectedValue(new Error('Network Error'));
    await expect(exportInvoiceItemsXlsx(filters)).rejects.toThrow('Network Error');
    expect(saved).toEqual([]);
  });
});

describe('exportInvoicesCsv', () => {
  it('stays today\'s file: the same endpoint and the invoices_<date>.csv name, with the dialog period', async () => {
    get.mockResolvedValue({ data: new Blob(['a,b']), headers: {} });
    await exportInvoicesCsv(filters);
    expect(get).toHaveBeenCalledWith('/invoices/export', expect.objectContaining({
      params: expect.objectContaining({ date_from: '2026-12-01', date_to: '2026-12-31', search: 'rice' }),
      responseType: 'blob',
    }));
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatch(/^invoices_\d{4}-\d{2}-\d{2}\.csv$/);
  });
});

describe('fetchInvoiceCount', () => {
  it('uses the list call with a page of one and the same filters', async () => {
    get.mockResolvedValue({ data: { items: [], total: 4, page: 1, page_size: 1, total_pages: 4 } });
    expect(await fetchInvoiceCount(filters)).toBe(4);
    expect(get).toHaveBeenCalledWith('/invoices/', {
      params: expect.objectContaining({
        page: 1,
        page_size: 1,
        search: 'rice',
        financial_year_id: 3,
        voucher_type: 'sales',
        date_from: '2026-12-01',
        date_to: '2026-12-31',
      }),
    });
  });
});
