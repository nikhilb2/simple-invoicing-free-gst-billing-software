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

import { PeriodTotalsPanel, TaxLedgerHero } from './TaxLedgerPage';
import type { TaxLedgerTotals } from '../types/api';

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

describe('PeriodTotalsPanel', () => {
  // 2 sales (5,500 at 5%), a credit note (650) and an IGST purchase (6,720 at 5%), as the API answers.
  const totals: TaxLedgerTotals = {
    debit_taxable: 5500, credit_taxable: 7370, net_taxable: -1870,
    debit_cgst: 137.5, debit_sgst: 137.5, debit_igst: 0, debit_total_tax: 275,
    credit_cgst: 16.25, credit_sgst: 16.25, credit_igst: 336, credit_total_tax: 368.5,
    net_cgst: 121.25, net_sgst: 121.25, net_igst: -336, net_total_tax: -93.5,
    debit_gross: 5775, credit_gross: 7738.5, net_gross: -1963.5,
    sales_taxable: 4850, sales_tax: 242.5, purchase_taxable: 6720, purchase_tax: 336,
  };

  function render(voucherType: 'all' | 'sales' | 'purchase', props: { totals?: TaxLedgerTotals; gstPayableShown?: boolean } = {}) {
    return renderToStaticMarkup(
      <PeriodTotalsPanel totals={totals} voucherType={voucherType} currency="INR" gstPayableShown {...props} />,
    );
  }

  /** What each tile says, tags dropped. */
  const tiles = (html: string) =>
    html.split('<div class="tax-total').filter((part) => part.includes('tax-total__value'))
      .map((part) => part.slice(part.indexOf('>') + 1).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());

  it('shows sales and purchases apart when both are in view', () => {
    const html = render('all');
    const [sales, purchases, ...rest] = tiles(html);
    expect(sales).toMatch(/^Sales after notes ₹\s?4,850\.00 GST ₹\s?242\.50 With GST ₹\s?5,092\.50$/);
    expect(purchases).toMatch(/^Purchases after notes ₹\s?6,720\.00 GST ₹\s?336\.00 With GST ₹\s?7,056\.00/);
    expect(rest).toEqual([]);
    expect(html).toContain('What you owe for each tax is under <strong>GST payable</strong>.');
    expect(html).not.toContain('GST bucket balances');
    expect(html).not.toContain('tax-total-flow__op');
    expect(html).not.toContain('tax-total--negative');
    expect(html).not.toMatch(/\b(Dr|Cr)\b/);
  });

  it('shows a side with more notes than bills as a minus', () => {
    const html = render('all', { totals: { ...totals, sales_taxable: -650, sales_tax: -32.5 } });
    expect(html.match(/tax-total--negative/g)).toHaveLength(1);
  });

  it('does not point a composition company to a panel it does not have', () => {
    const html = render('all', { gstPayableShown: false });
    expect(html).toContain('Taxable value is before GST.');
    expect(html).not.toContain('GST payable');
  });

  it.each(['sales', 'purchase'] as const)('keeps the equation and the tax balances for %s only', (voucherType) => {
    const html = render(voucherType);
    expect(tiles(html).map((tile) => tile.split(' ₹')[0].split(' -')[0])).toEqual([
      'Taxable value', 'GST', 'Gross value Taxable + GST', 'CGST', 'SGST', 'IGST',
    ]);
    expect(html).toContain('GST bucket balances');
    expect(html.match(/tax-total-flow__op/g)).toHaveLength(2);
    expect(html).not.toContain('after notes');
  });
});
