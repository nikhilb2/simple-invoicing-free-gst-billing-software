import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  if (typeof globalThis.localStorage?.getItem !== 'function') {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: () => null,
        setItem: () => {},
        removeItem: () => {},
        clear: () => {},
      },
    });
  }
});

import { TaxLedgerHero } from './TaxLedgerPage';

function renderHero(company: Record<string, unknown>, props: { rows?: number; bare?: boolean } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  client.setQueryData(['company-setup-required'], company);
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <TaxLedgerHero {...props} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('TaxLedgerHero', () => {
  it('links a regular company to GSTR-1 filing', () => {
    const html = renderHero({ id: 1, gst_registration_type: 'regular' }, { rows: 3 });
    expect(html).toContain('href="/gstr1"');
    expect(html).toContain('>GSTR-1 filing</a>');
    expect(html).not.toContain('CMP-08 &amp; GSTR-4');
  });

  it('links a composition company to CMP-08 & GSTR-4 instead of GSTR-1 filing', () => {
    const html = renderHero({ id: 1, gst_registration_type: 'composition', composition_category: 'trader' }, { rows: 3 });
    expect(html).toContain('href="/composition-returns"');
    expect(html).toContain('>CMP-08 &amp; GSTR-4</a>');
    expect(html).not.toContain('GSTR-1 filing');
    expect(html).not.toContain('href="/gstr1"');
  });
});
