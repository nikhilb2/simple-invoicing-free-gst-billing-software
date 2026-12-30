import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import type { Ledger, LedgerStatement, LedgerStatementEntry } from '../types/api';
import LedgerViewPage from './LedgerViewPage';

const renderState = vi.hoisted(() => {
  vi.stubGlobal('localStorage', {
    getItem: () => null,
    setItem: () => undefined,
    removeItem: () => undefined,
    clear: () => undefined,
  });

  return { statement: null as LedgerStatement | null, nullStateCalls: 0 };
});

vi.mock('../context/FYContext', () => ({
  useFY: () => ({
    activeFY: { id: 1, label: '2026-27', start_date: '2026-04-01', end_date: '2027-03-31', is_active: true, is_locked: false },
  }),
}));

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  return {
    ...actual,
    useState: (initial: unknown) => {
      // The page loads the ledger and statement in effects, which do not run during server rendering.
      if (initial === null) {
        renderState.nullStateCalls += 1;
        if (renderState.nullStateCalls === 1) return [baseLedger, vi.fn()];
        if (renderState.nullStateCalls === 2) return [renderState.statement, vi.fn()];
      }
      if (initial === true) return [false, vi.fn()];
      return actual.useState(initial as never);
    },
  };
});

const baseLedger: Ledger = {
  id: 1,
  name: 'Anil Gupta Traders',
  address: '14 MG Road, Pune',
  gst: '27AABCA1234R1Z5',
  pan: 'AABCA1234R',
  party_type: 'customer',
  opening_balance: 12500,
  phone_number: '98765 43210',
  email: 'anil@example.com',
  website: null,
  bank_name: null,
  branch_name: null,
  account_name: null,
  account_number: null,
  ifsc_code: null,
};

const sampleEntry: LedgerStatementEntry = {
  entry_id: 10,
  entry_type: 'invoice',
  date: '2026-05-01',
  voucher_type: 'Sales Invoice',
  reference_number: 'INV-2026-001',
  particulars: 'Sales Invoice INV-2026-001',
  debit: 1000,
  credit: 0,
  balance: 1000,
};

function makeStatement(overrides: Partial<LedgerStatement>): LedgerStatement {
  return {
    ledger: baseLedger,
    from_date: '2026-04-01',
    to_date: '2027-03-31',
    opening_balance: 0,
    period_debit: 0,
    period_credit: 0,
    closing_balance: 0,
    entries: [],
    fy_label: '2026-27',
    financial_year_id: 1,
    ...overrides,
  };
}

function renderLedgerView(statement: LedgerStatement | null) {
  renderState.statement = statement;
  renderState.nullStateCalls = 0;
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={['/ledgers/1']}>
        <Routes>
          <Route path="/ledgers/:id" element={<LedgerViewPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('LedgerViewPage Period view Preview / PDF button (issue 1466)', () => {
  it('shows Preview / PDF when there are no entries but opening balance is positive', () => {
    const html = renderLedgerView(makeStatement({ opening_balance: 12500, closing_balance: 12500, entries: [] }));
    expect(html).toContain('aria-label="Preview statement PDF"');
    expect(html).toContain('Preview / PDF');
    expect(html).toContain('No voucher entries in the selected period.');
    expect(html.indexOf('Balance brought forward')).toBeLessThan(
      html.indexOf('No voucher entries in the selected period.'),
    );
  });

  it('shows Preview / PDF when there are no entries and opening balance is negative', () => {
    const html = renderLedgerView(makeStatement({ opening_balance: -2500, closing_balance: -2500, entries: [] }));
    expect(html).toContain('aria-label="Preview statement PDF"');
    expect(html).toContain('Preview / PDF');
  });

  it('shows Preview / PDF when opening balance is zero but entries exist', () => {
    const html = renderLedgerView(makeStatement({ opening_balance: 0, period_debit: 1000, closing_balance: 1000, entries: [sampleEntry] }));
    expect(html).toContain('aria-label="Preview statement PDF"');
  });

  it('hides Preview / PDF when opening balance is zero and entries are empty', () => {
    const html = renderLedgerView(makeStatement({ opening_balance: 0, entries: [] }));
    expect(html).not.toContain('aria-label="Preview statement PDF"');
    expect(html).not.toContain('Preview / PDF');
  });

  it('hides Preview / PDF while statement is not loaded', () => {
    const html = renderLedgerView(null);
    expect(html).not.toContain('aria-label="Preview statement PDF"');
  });

  it('shows only the voucher type when a statement reference number is missing', () => {
    const html = renderLedgerView(makeStatement({
      entries: [{ ...sampleEntry, reference_number: null }],
    }));
    expect(html).toContain('<strong>Sales Invoice</strong>');
    expect(html).not.toContain('#10');
  });

  it('uses a non-ID fallback for allocated invoices without a number', () => {
    const html = renderLedgerView(makeStatement({
      entries: [{
        ...sampleEntry,
        entry_type: 'payment',
        reference_number: 'PAY-2026-001',
        invoice_allocations: [{ invoice_id: 42, invoice_number: null, allocated_amount: 250 }],
      }],
    }));
    expect(html).toContain('Invoice number unavailable');
    expect(html).not.toContain('#42');
  });

  it('preserves the business invoice number in allocation chips', () => {
    const html = renderLedgerView(makeStatement({
      entries: [{
        ...sampleEntry,
        entry_type: 'payment',
        reference_number: 'PAY-2026-001',
        invoice_allocations: [{ invoice_id: 42, invoice_number: 'INV-2026-042', allocated_amount: 250 }],
      }],
    }));
    expect(html).toContain('INV-2026-042');
    expect(html).not.toContain('#42');
  });
});

describe('LedgerViewPage paid status on bills (issue 1943)', () => {
  const purchase: LedgerStatementEntry = {
    ...sampleEntry,
    voucher_type: 'Purchase',
    reference_number: 'PINV-2026-002',
    supplier_invoice_number: 'SGT/256',
    particulars: 'Purchase bill',
    payment_status: 'partial',
    remaining_amount: 2720,
  };

  it("titles a bill with the supplier's number, then our number and what is left", () => {
    const html = renderLedgerView(makeStatement({ entries: [purchase] }));
    expect(html).toContain('<strong>SGT/256</strong>');
    expect(html).toContain('Purchase bill · <span class="statement-bill__our-number">our no. PINV-2026-002</span>');
    expect(html).toContain('Part paid · ₹2,720.00 left');
  });

  it('shows only our number when the bill has no supplier number', () => {
    const html = renderLedgerView(makeStatement({
      entries: [{ ...purchase, supplier_invoice_number: null, payment_status: 'unpaid' }],
    }));
    expect(html).toContain('<strong>PINV-2026-002</strong>');
    expect(html).not.toContain('our no.');
    expect(html).toContain('status-chip--error statement-bill__status">Unpaid</span>');
  });

  it("names the supplier's bills on a payment, in the same words", () => {
    const html = renderLedgerView(makeStatement({
      entries: [{
        ...sampleEntry,
        entry_type: 'payment',
        voucher_type: 'Payment',
        reference_number: 'PAY-2026-002',
        invoice_allocations: [{
          invoice_id: 2,
          invoice_number: 'PINV-2026-002',
          supplier_invoice_number: 'SGT/256',
          payment_status: 'partial',
          allocated_amount: 4000,
        }],
      }],
    }));
    expect(html).toContain('Against bills (1)');
    expect(html).toContain('receipt-allocation-chip__invoice">SGT/256</span>');
    expect(html).toContain('receipt-allocation-chip__status--partial">Part paid</span>');
    expect(html).not.toContain('statement-bill__status');
  });

  it('starts on the All filter', () => {
    const html = renderLedgerView(makeStatement({ entries: [purchase] }));
    expect(html).toContain('role="group" aria-label="Show"');
    expect(html).toContain('class="scope-preset scope-preset--on" aria-pressed="true">All</button>');
    expect(html).toContain('aria-pressed="false">Unpaid</button>');
    expect(html).toContain('aria-pressed="false">Paid</button>');
  });
});
