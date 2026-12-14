import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AxiosError } from 'axios';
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
function renderFailedFeed(companyHasInvoice: boolean) {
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
  lists[0].setState({ status: 'error', error: new AxiosError('Network Error', 'ERR_NETWORK'), data: undefined, fetchStatus: 'idle' });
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
});
