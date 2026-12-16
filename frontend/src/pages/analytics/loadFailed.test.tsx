import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { analyticsQueryKeys } from '../../features/analytics/queryKeys';
import type { AnalyticsFilters } from '../../features/analytics/types';
import { AnalyticsLoadContext } from '../../features/analytics/useReportLoad';
import { LOAD_FAILED_WHAT, loadFailedMessage } from '../../utils/loadFailure';
import MonthlySalesTab from './MonthlySalesTab';

const filters: AnalyticsFilters = { voucherType: 'sales' };

// A request that failed leaves the query in this state; an effect never runs here.
function render(state: 'failed' | 'retrying' | 'loaded', reason: string | null = null) {
  // Without this a mounted failed query asks again at once, which a render in Node would show as loading.
  const client = new QueryClient({ defaultOptions: { queries: { retryOnMount: false } } });
  const key = analyticsQueryKeys.monthlySales(filters);
  if (state !== 'loaded') {
    const error = Object.assign(new Error('Network Error'), { isAxiosError: true, response: reason ? { status: 403, data: { detail: reason } } : undefined });
    client.getQueryCache().build(client, { queryKey: key }).setState({ status: 'error', error, fetchStatus: state === 'retrying' ? 'fetching' : 'idle', errorUpdateCount: 1, errorUpdatedAt: 1 });
  } else {
    client.setQueryData(key, {
      period: { from_date: '2026-04-01', to_date: '2027-03-31' },
      rows: [],
      totals: { invoice_count: 0, total_sales: 0, taxable_value: 0, gst_collected: 0, discount_given: 0, average_invoice_value: 0 },
      currency_code: 'INR',
    });
  }
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <AnalyticsLoadContext.Provider value={{ loadedOnce: { current: state === 'loaded' }, setFirstLoadFailed: () => {} }}>
        <MonthlySalesTab filters={filters} />
      </AnalyticsLoadContext.Provider>
    </QueryClientProvider>,
  );
}

describe('Analytics report when the server does not answer (issue 1778)', () => {
  it('says your sales report could not be loaded, with Try again, instead of "Unable to load month-wise sales."', () => {
    const html = render('failed');
    expect(html).toContain(loadFailedMessage(LOAD_FAILED_WHAT.analytics));
    expect(html).toContain('role="alert"');
    expect(html.match(/>Try again<\/button>/g)).toHaveLength(1);
    expect(html).not.toContain('Unable to load month-wise sales');
    expect(html).not.toContain('Export CSV');
    expect(html).not.toContain('No invoices in this period');
    expect(html).not.toContain('toast');
  });

  it('says it is loading while Try again asks again, instead of keeping the message', () => {
    const html = render('retrying');
    expect(html).toContain('Loading month-wise sales…');
    expect(html).not.toContain('could not be loaded');
    expect(html).not.toContain('Try again');
  });

  it('shows the report as before when it did load', () => {
    const html = render('loaded');
    expect(html).not.toContain('could not be loaded');
    expect(html).toContain('No invoices in this period.');
  });
});
