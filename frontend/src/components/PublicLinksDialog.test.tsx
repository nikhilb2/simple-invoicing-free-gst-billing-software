import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import PublicLinksDialog from './PublicLinksDialog';
import { shareQueryKeys } from '../features/share/queryKeys';
import type { ShareLink, ShareResourceType } from '../types/api';

function link(overrides: Partial<ShareLink>): ShareLink {
  return {
    id: 1,
    token: 'tok',
    url: 'https://example.test/s/tok',
    resource_type: 'ledger_statement',
    resource_id: 7,
    from_date: null,
    to_date: null,
    view_count: 0,
    last_viewed_at: null,
    created_at: '2026-11-01T00:00:00Z',
    ...overrides,
  };
}

function render(resourceType: ShareResourceType | undefined, links: ShareLink[]) {
  const client = new QueryClient();
  client.setQueryData(shareQueryKeys.list(resourceType ?? 'ledger_statement', 7), links);
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <PublicLinksDialog resourceType={resourceType} resourceId={7} title="Ravi Kumar" onClose={() => {}} />
    </QueryClientProvider>,
  );
}

describe('PublicLinksDialog', () => {
  it('lists a sales person’s report links by period and bill filter', () => {
    const html = render('sales_report', [
      link({ id: 2, resource_type: 'sales_report', from_date: '2026-12-01', to_date: '2026-12-07', status_filter: 'unpaid' }),
      link({ id: 1, resource_type: 'sales_report', from_date: '2026-04-01', to_date: '2027-03-31', status_filter: 'all' }),
    ]);
    expect(html).toContain('Ravi Kumar');
    expect(html).toContain('can view the report');
    expect(html).not.toContain('reminder');
    expect(html).toContain('01-12-2026 to 07-12-2026 · Unpaid bills');
    expect(html).toContain('01-04-2026 to 31-03-2027 · All bills');
    expect(html.match(/>Revoke</g)).toHaveLength(2);
  });

  it('says when a sales person has no live links', () => {
    expect(render('sales_report', [])).toContain('No live public links for this sales person.');
  });

  it('keeps the ledger statement wording by default', () => {
    const html = render(undefined, [link({})]);
    expect(html).toContain('can view the statement');
    expect(html).toContain('Always current (payment reminders)');
    expect(html).not.toContain('Unpaid bills');
  });
});
