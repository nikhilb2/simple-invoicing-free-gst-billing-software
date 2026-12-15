import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AxiosError, type AxiosResponse } from 'axios';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import InvoicesAdvancedView from './InvoicesAdvancedView';
import { invoiceQueryKeys } from '../features/invoices/queryKeys';
import { FIRST_INVOICE_QUERY_KEY } from '../features/firstInvoiceTour/tourSteps';
import { activeCompanyId } from '../utils/getStarted';
import { FEED_EMPTY_NO_INVOICES, FEED_LOAD_FAILED } from '../utils/salesEmptyMessages';

vi.hoisted(() => {
  const store: Record<string, string> = {};
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => (key in store ? store[key] : null),
    setItem: (key: string, value: string) => { store[key] = String(value); },
    removeItem: (key: string) => { delete store[key]; },
  });
});

vi.mock('../context/FYContext', () => ({
  useFY: () => ({ activeFY: { id: 1, start_date: '2026-04-01', end_date: '2027-03-31' }, loading: false }),
}));

/** The invoice list request failed with no answer; company and product requests are fine. */
function renderFailedFeed(companyHasInvoice: boolean, error: Error = new AxiosError('Network Error', 'ERR_NETWORK'), data: unknown = undefined) {
  // retryOnMount off: a failed query stays failed on the second render, as it does between retries.
  const client = new QueryClient({ defaultOptions: { queries: { retryOnMount: false } } });
  client.setQueryData([...FIRST_INVOICE_QUERY_KEY, activeCompanyId()], companyHasInvoice);
  client.setQueryData(invoiceQueryKeys.company, { currency_code: 'INR' });
  client.setQueryData(invoiceQueryKeys.products, []);
  const tree = () => (
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/invoices-view']}>
        <InvoicesAdvancedView />
      </MemoryRouter>
    </QueryClientProvider>
  );
  // The first render creates the list query under its real key; fail it, render again.
  renderToStaticMarkup(tree());
  const lists = client.getQueryCache().findAll({ queryKey: ['invoices', 'list'] });
  expect(lists).toHaveLength(1);
  lists[0].setState({ status: 'error', error, data, fetchStatus: 'idle' });
  return renderToStaticMarkup(tree());
}

describe('Invoice Feed when the invoice list does not load (issue 1760)', () => {
  it.each([
    { who: 'a company with bills', companyHasInvoice: true },
    { who: 'a brand-new company', companyHasInvoice: false },
  ])('says the bills could not be loaded, with Try again, for $who', ({ companyHasInvoice }) => {
    const html = renderFailedFeed(companyHasInvoice);
    expect(html).toContain('Your bills could not be loaded. Check your internet and try again.');
    expect(html).toContain(FEED_LOAD_FAILED);
    expect(html).toContain('>Try again</button>');
    expect(html).not.toContain('No invoices registered yet');
    expect(html).not.toContain(FEED_EMPTY_NO_INVOICES);
    expect(html).not.toContain('Create First Invoice');
    expect(html).not.toContain('invoice-feed-view__error');
    expect(html).not.toContain('Network Error');
  });

  it('hides the Sales line and both summaries while the message shows (issue 1778)', () => {
    for (const companyHasInvoice of [true, false]) {
      const html = renderFailedFeed(companyHasInvoice);
      expect(html).toContain(FEED_LOAD_FAILED);
      expect(html).not.toContain('Sales ₹');
      expect(html).not.toContain('Summary of all pages');
      expect(html).not.toContain('Summary of current visible page');
      expect(html).not.toContain('₹0.00');
    }
  });

  it("shows the server's own text when it answered with an error (issue 1778)", () => {
    const refused = new AxiosError('Request failed', 'ERR_BAD_REQUEST', undefined, undefined, {
      status: 403,
      data: { detail: 'You do not have permission to view bills.' },
    } as AxiosResponse);
    const html = renderFailedFeed(true, refused);
    expect(html).toContain('Your bills could not be loaded. You do not have permission to view bills.');
    expect(html).not.toContain('Check your internet');
  });

  it('keeps the bills and the totals when a refresh fails with bills on screen (issue 1778)', () => {
    const bill = {
      id: 1, invoice_number: 'INV-77', voucher_type: 'sales', status: 'active', payment_status: 'unpaid',
      outstanding_amount: 500, total_amount: 500, total_tax_amount: 0, invoice_date: '2026-11-01',
      due_date: '2026-11-01', ledger_id: 7, ledger: null, items: [],
    };
    const page = { items: [bill], total: 1, total_pages: 1, page: 1, page_size: 20, summary: { total_listed: 500, credit_total: 0, debit_total: 500, cancelled_total: 0 } };
    const html = renderFailedFeed(true, new AxiosError('Network Error', 'ERR_NETWORK'), page);
    expect(html).toContain('INV-77');
    expect(html).toContain('Summary of all pages');
    expect(html).toContain('Summary of current visible page');
    expect(html).not.toContain(FEED_LOAD_FAILED);
    expect(html).not.toContain('>Try again</button>');
  });
});
