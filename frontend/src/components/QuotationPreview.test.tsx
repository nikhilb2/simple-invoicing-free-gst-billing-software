import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { Ledger, Quotation } from '../types/api';

vi.hoisted(() => {
  Object.defineProperty(globalThis, 'localStorage', {
    value: {
      getItem: () => null,
      setItem: () => undefined,
      removeItem: () => undefined,
      clear: () => undefined,
    },
    configurable: true,
  });
});

/** Renders the preview with its Share sheet open, and returns the phone the sheet was given. */
async function sharePhone(quotation: Quotation) {
  vi.resetModules();
  vi.doMock('react', async (importOriginal) => {
    const actual = await importOriginal<typeof import('react')>();
    let useStateCall = 0;
    return {
      ...actual,
      useState: (initial: unknown) => {
        useStateCall += 1;
        // The first state in QuotationPreview is showShareModal.
        if (useStateCall === 1) {
          return [true, vi.fn()];
        }
        return actual.useState(initial as never);
      },
    };
  });
  vi.doMock('./ShareModal', () => ({
    default: ({ phone }: { phone?: string | null }) => (
      <output data-testid="share-phone">{phone ?? '(none)'}</output>
    ),
  }));
  vi.doMock('../api/quotationPdf', () => ({
    fetchQuotationPdf: vi.fn(() => Promise.resolve(new Blob())),
  }));

  const { default: IsolatedQuotationPreview } = await import('./QuotationPreview');
  const html = renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <IsolatedQuotationPreview quotation={quotation} onClose={() => {}} />
    </QueryClientProvider>,
  );
  const match = html.match(/<output data-testid="share-phone">([^<]*)<\/output>/);
  expect(match, 'Share sheet should be rendered').not.toBeNull();
  return match![1];
}

function quotation(documentType: Quotation['document_type'], ledger: Partial<Ledger> | null) {
  return {
    id: 7,
    quotation_number: documentType === 'proforma' ? 'PI-2026-001' : 'QT-2026-001',
    document_type: documentType,
    status: 'open',
    ledger_phone: '98111 11111',
    ledger: ledger as Ledger | null,
  } as Quotation;
}

describe('quotation preview share phone source', () => {
  it.each(['quotation', 'proforma'] as const)(
    'passes the customer phone saved now (ledger.phone_number) to ShareModal for a %s, not ledger_phone',
    async (documentType) => {
      const phone = await sharePhone(quotation(documentType, { phone_number: '98999 99999' }));
      expect(phone).toBe('98999 99999');
    },
  );

  it('passes no phone when the customer phone has been cleared, without falling back to ledger_phone', async () => {
    const phone = await sharePhone(quotation('quotation', { phone_number: '' }));
    expect(phone).toBe('');
  });

  it('passes no phone when the response carries no customer record', async () => {
    const phone = await sharePhone(quotation('quotation', null));
    expect(phone).toBe('(none)');
  });
});
