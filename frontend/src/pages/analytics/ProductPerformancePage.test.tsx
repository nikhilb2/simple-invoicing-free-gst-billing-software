import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../context/FYContext', () => ({
  useFY: () => ({ activeFY: { id: 1, label: '2026-27', start_date: '2026-04-01', end_date: '2027-03-31' }, financialYears: [] }),
}));
vi.mock('./AnalyticsFilters', () => ({ default: () => null }));

import ProductPerformancePage from './ProductPerformancePage';

function heading(client: QueryClient) {
  const html = renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/analytics/products/7?from=2026-12-09&to=2026-12-01']}>
        <Routes>
          <Route path="/analytics/products/:productId" element={<ProductPerformancePage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return html.match(/<h1 class="page-title">([^<]*)<\/h1>/)?.[1];
}

describe('ProductPerformancePage with a reversed range', () => {
  it('names the product in the heading instead of Loading', () => {
    const client = new QueryClient();
    client.setQueryData(['products', 'detail', 7], { id: 7, name: 'Steel bolt M8' });
    expect(heading(client)).toBe('Steel bolt M8');
  });

  it('keeps Loading until the name arrives', () => {
    expect(heading(new QueryClient())).toBe('Loading…');
  });
});
