import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import QuotationsPage from './QuotationsPage';
import { quotationQueryKeys } from '../features/quotations/queryKeys';
import { FIRST_INVOICE_QUERY_KEY } from '../features/firstInvoiceTour/tourSteps';
import { activeCompanyId } from '../utils/getStarted';
import type { PaginatedQuotations } from '../types/api';

function render(initialEntry = '/quotations', data?: PaginatedQuotations, hasInvoice?: boolean) {
  const client = new QueryClient();
  if (hasInvoice !== undefined) {
    client.setQueryData([...FIRST_INVOICE_QUERY_KEY, activeCompanyId()], hasInvoice);
  }
  if (data) {
    const params = new URLSearchParams(initialEntry.split('?')[1] ?? '');
    const status = params.get('status') ?? undefined;
    client.setQueryData(
      quotationQueryKeys.list({
        page: 1,
        pageSize: 20,
        search: '',
        status: status as never,
        documentType: undefined,
      }),
      data,
    );
  }
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <QuotationsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const empty: PaginatedQuotations = {
  items: [],
  total: 0,
  page: 1,
  page_size: 20,
  total_pages: 1,
  status_counts: {},
};

describe('QuotationsPage', () => {
  it('starts both documents from the composer', () => {
    const html = render();
    expect(html).toContain('href="/invoices?new=quotation"');
    expect(html).toContain('href="/invoices?new=proforma"');
  });

  it('says plainly that nothing here touches the books', () => {
    const html = render();
    expect(html).toContain('nothing here affects stock, ledgers, reports or returns');
  });

  it('offers a chip for every status, including the derived one', () => {
    const html = render();
    for (const label of ['All', 'Open', 'Accepted', 'Expired', 'Converted', 'Declined', 'Cancelled']) {
      expect(html).toContain(`>${label}<`);
    }
  });

  it('shows a loading state before the first response', () => {
    expect(render()).toContain('Loading quotations');
  });

  it('explains what a quotation is when there are none', () => {
    const html = render('/quotations', empty);
    expect(html).toContain('No quotations yet');
    expect(html).toContain('moves no stock');
  });

  it('with no bill at all, shows the first-bill block in the list and keeps the note above', () => {
    const html = render('/quotations', empty, false);
    expect(html).toContain('>No bills yet</h3>');
    expect(html).toContain('Your first bill takes about a minute.');
    expect(html).toContain('>Finish your first bill</button>');
    expect(html).not.toContain('No quotations yet');
    expect(html).not.toContain('Nothing matches these filters');
  });

  it('with bills, keeps today\'s empty message and no first-bill block', () => {
    const html = render('/quotations', empty, true);
    expect(html).toContain('No quotations yet');
    expect(html).not.toContain('No bills yet');
    expect(html).not.toContain('Finish your first bill');
  });

  it('with bills and a filter that matches nothing, keeps the filter message', () => {
    const html = render('/quotations?status=expired', empty, true);
    expect(html).toContain('Nothing matches these filters');
    expect(html).not.toContain('No bills yet');
  });

  it('counts on the chips', () => {
    const html = render('/quotations', { ...empty, status_counts: { open: 4, expired: 2 } });
    expect(html).toContain('Open (4)');
    expect(html).toContain('Expired (2)');
  });

  it('has a different message when a filter comes up empty', () => {
    const html = render('/quotations?status=expired', empty);
    expect(html).toContain('Nothing matches these filters');
    expect(html).toContain('aria-pressed="true"');
  });

  it('never offers anything to do with payment', () => {
    expect(render('/quotations', empty)).not.toMatch(/Paid|Unpaid|Record payment|Pay by/);
  });
});

describe('the status filters (issue 1088)', () => {
  it('use the wrapping chip row, not the stacking button row', () => {
    // .button-row stacks its buttons full width under 720px, so on a phone
    // the seven filters filled the screen and the list was below the fold
    // (#1088). .chip-row keeps one wrapping row, as the Credit / Debit Notes
    // filters already do.
    const html = render('/quotations');
    expect(html).toContain('class="chip-row"');
    expect(html).not.toMatch(/class="button-row"[^>]*aria-label="Filter by status"/);
    expect(html).toContain('aria-label="Filter by status"');
  });

  it('keep the same chips and the pressed state', () => {
    const html = render('/quotations');
    expect(html).toContain('>All</button>');
    expect(html).toContain('aria-pressed="true"');
  });
});
