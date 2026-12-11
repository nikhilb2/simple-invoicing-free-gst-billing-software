import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, test, vi } from 'vitest';
import InvoiceCreditChip from './InvoiceCreditChip';
import InvoicesCompactCard from './InvoicesCompactCard';
import InvoicesTable from './InvoicesTable';
import { invoiceCreditStatusMeta } from '../common/invoiceCreditStatus';
import type { Invoice } from '../types/api';

const note = (id: number, number: string, total: number) => ({ id, credit_note_number: number, total_amount: total });

function bill(overrides: Partial<Invoice>): Invoice {
  return {
    id: 12,
    invoice_number: 'INV-2026-001',
    voucher_type: 'sales',
    status: 'active',
    payment_status: 'unpaid',
    outstanding_amount: 4808,
    total_amount: 4808,
    total_tax_amount: 708,
    invoice_date: '2026-12-11',
    due_date: null,
    ledger_id: 7,
    ledger: null,
    items: [],
    credit_status: 'not_credited',
    credit_notes: [],
    credited_amount: 0,
    ...overrides,
  } as Invoice;
}

const chip = (invoice: Invoice) => renderToStaticMarkup(
  <MemoryRouter><InvoiceCreditChip invoice={invoice} currencyCode="INR" /></MemoryRouter>,
);
const text = (html: string) => html.replace(/<[^>]*>/g, '');

describe('InvoiceCreditChip wording', () => {
  test('no chip without an active note', () => {
    expect(chip(bill({}))).toBe('');
    expect(chip(bill({ credit_notes: undefined }))).toBe('');
  });

  test('one note over several bills shows its own share of the bill, not the note total', () => {
    const html = chip(bill({ credit_status: 'partially_credited', credit_notes: [note(5, 'CN-2026-006', 4248)], credited_amount: 2124 }));
    expect(text(html)).toBe('Credit note CN-2026-006 · ₹2,124.00 credited');
    expect(html).toContain('href="/credit-notes?note=5"');
  });

  test('one note, partly credited: number and its total, amber, links to the note', () => {
    const html = chip(bill({ credit_status: 'partially_credited', credit_notes: [note(5, 'CN-2026-001', 2124)], credited_amount: 2124 }));
    expect(text(html)).toBe('Credit note CN-2026-001 · ₹2,124.00 credited');
    expect(html).toContain('href="/credit-notes?note=5"');
    expect(html).toContain(invoiceCreditStatusMeta.partially_credited.background);
  });

  test('two notes, partly credited: count and the sum, links to the list filtered to the bill', () => {
    const html = chip(bill({
      credit_status: 'partially_credited',
      credit_notes: [note(5, 'CN-2026-001', 2000), note(6, 'CN-2026-002', 1000)],
      credited_amount: 3000,
    }));
    expect(text(html)).toBe('2 credit notes · ₹3,000.00 credited');
    expect(html).toContain('href="/credit-notes?bill=12"');
  });

  test('fully credited by one note: green, number only', () => {
    const html = chip(bill({ credit_status: 'fully_credited', credit_notes: [note(5, 'CN-2026-001', 4808)], credited_amount: 4808 }));
    expect(text(html)).toBe('Fully credited · CN-2026-001');
    expect(html).toContain(invoiceCreditStatusMeta.fully_credited.background);
  });

  test('fully credited by several notes', () => {
    const html = chip(bill({
      credit_status: 'fully_credited',
      credit_notes: [note(5, 'CN-2026-001', 2000), note(6, 'CN-2026-002', 2808)],
      credited_amount: 4808,
    }));
    expect(text(html)).toBe('Fully credited · 2 credit notes');
  });

  test('purchase bill: debit notes', () => {
    expect(text(chip(bill({ voucher_type: 'purchase', credit_status: 'partially_credited', credit_notes: [note(9, 'DN-2026-001', 500)], credited_amount: 500 }))))
      .toBe('Debit note DN-2026-001 · ₹500.00 debited');
    expect(text(chip(bill({
      voucher_type: 'purchase',
      credit_status: 'partially_credited',
      credit_notes: [note(9, 'DN-2026-001', 500), note(10, 'DN-2026-002', 250)],
      credited_amount: 750,
    })))).toBe('2 debit notes · ₹750.00 debited');
  });
});

describe('where the chip shows', () => {
  const credited = bill({ credit_status: 'partially_credited', credit_notes: [note(5, 'CN-2026-001', 2124)], credited_amount: 2124 });

  test('card: under the Tax line', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter><InvoicesCompactCard invoice={credited} currencyCode="INR" onPreview={vi.fn()} /></MemoryRouter>,
    );
    expect(html.indexOf('Tax:')).toBeGreaterThan(-1);
    expect(html.indexOf('invoice-credit-chip')).toBeGreaterThan(html.indexOf('Tax:'));
  });

  test('table: in the Amount cell', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter><InvoicesTable invoices={[credited]} currencyCode="INR" onRowClick={vi.fn()} /></MemoryRouter>,
    );
    expect(html).toContain('invoice-credit-chip');
    expect(html).toMatch(/invoice-feed-table__amount[^>]*>₹4,808\.00<div><a [^>]*invoice-credit-chip/);
  });

  test('card and table are unchanged without a note', () => {
    const plain = bill({});
    expect(renderToStaticMarkup(
      <MemoryRouter><InvoicesCompactCard invoice={plain} currencyCode="INR" onPreview={vi.fn()} /></MemoryRouter>,
    )).not.toContain('invoice-credit-chip');
    expect(renderToStaticMarkup(
      <MemoryRouter><InvoicesTable invoices={[plain]} currencyCode="INR" onRowClick={vi.fn()} /></MemoryRouter>,
    )).not.toContain('invoice-credit-chip');
  });
});
