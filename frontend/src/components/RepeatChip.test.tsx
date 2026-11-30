import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, test, vi } from 'vitest';
import InvoicesCompactCard from './InvoicesCompactCard';
import InvoicesTable from './InvoicesTable';
import type { Invoice } from '../types/api';

function invoice(overrides: Partial<Invoice>): Invoice {
  return {
    id: 4,
    invoice_number: 'INV-2026-004',
    voucher_type: 'sales',
    status: 'active',
    payment_status: 'unpaid',
    outstanding_amount: 17700,
    total_amount: 17700,
    total_tax_amount: 2700,
    invoice_date: '2026-12-01',
    due_date: null,
    ledger_id: 7,
    ledger: null,
    items: [],
    ...overrides,
  } as Invoice;
}

const repeating = { repeat_day: 1, repeat_until: null, repeat_next_date: '2027-01-01' };

function card(inv: Invoice) {
  return renderToStaticMarkup(<InvoicesCompactCard invoice={inv} currencyCode="INR" onPreview={vi.fn()} />);
}

function table(inv: Invoice) {
  return renderToStaticMarkup(
    <MemoryRouter><InvoicesTable invoices={[inv]} currencyCode="INR" onRowClick={vi.fn()} /></MemoryRouter>,
  );
}

describe('Monthly chip', () => {
  test('sits before the Sales badge on the card of the bill that carries the repeat', () => {
    const html = card(invoice(repeating));
    expect(html).toContain('Monthly');
    expect(html).toContain('title="Repeats every month on the 1st. Next: 1 Jan."');
    expect(html).toContain('aria-label="Repeats every month on the 1st. Next: 1 Jan."');
    expect(html.indexOf('repeat-chip')).toBeLessThan(html.indexOf('invoice-type-badge--sales'));
  });

  test('is not on a bill that does not repeat (an older bill of the series)', () => {
    expect(card(invoice({}))).not.toContain('Monthly');
  });

  test('is not on a cancelled bill', () => {
    expect(card(invoice({ ...repeating, status: 'cancelled' }))).not.toContain('Monthly');
  });

  test('shows next to the bill number in the table', () => {
    const html = table(invoice(repeating));
    expect(html).toMatch(/invoice-feed-table__invoice-number">INV-2026-004 <span class="repeat-chip"/);
    expect(table(invoice({}))).not.toContain('Monthly');
  });
});
