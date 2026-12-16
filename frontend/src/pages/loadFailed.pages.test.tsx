import { renderToStaticMarkup } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ComponentType } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import DashboardPage from './DashboardPage';
import LedgersPage from './LedgersPage';
import InvoiceDuesPage from './InvoiceDuesPage';
import CreditNotesPage from './CreditNotesPage';
import DayBookPage from './DayBookPage';
import CashBankPage from './CashBankPage';
import TaxLedgerPage from './TaxLedgerPage';
import TdsReportPage from './TdsReportPage';
import CreditNotesList from './credit-notes/CreditNotesList';
import { FIRST_INVOICE_QUERY_KEY } from '../features/firstInvoiceTour/tourSteps';
import { activeCompanyId } from '../utils/getStarted';
import { LOAD_FAILED_WHAT, loadFailedMessage } from '../utils/loadFailure';
import type { LoadState } from '../utils/loadStatus';
import type { CreditNote } from '../types/api';

vi.hoisted(() => {
  const store: Record<string, string> = {};
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => (key in store ? store[key] : null),
    setItem: (key: string, value: string) => { store[key] = String(value); },
    removeItem: (key: string) => { delete store[key]; },
  });
});

vi.mock('../context/FYContext', () => ({
  useFY: () => ({ activeFY: { id: 1, start_date: '2026-04-01', end_date: '2027-03-31' }, fyList: [], loading: false }),
}));
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ isAdmin: true, companyRole: 'admin', userRole: 'admin', profileLoaded: true }),
}));
vi.mock('../store/useAuthStore', () => ({
  useAuthStore: Object.assign(
    (select: (state: object) => unknown) => select({ companyRole: 'admin', token: null }),
    { getState: () => ({ token: null, logout: vi.fn() }) },
  ),
}));

// An effect never runs under renderToStaticMarkup, so the status a request would have
// left is set here; the transitions themselves are tested in utils/loadStatus.test.ts.
let status: LoadState = { status: 'loading', everLoaded: false, reason: null };
vi.mock('../hooks/useLoadStatus', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../hooks/useLoadStatus')>()),
  useLoadStatus: () => ({ state: status, start: () => {}, succeed: () => {}, fail: () => null }),
}));

const firstLoadFailed = (reason: string | null = null): LoadState => ({ status: 'failed', everLoaded: false, reason });
const changeFailed = (): LoadState => ({ status: 'failed', everLoaded: true, reason: null });
const refreshFailed = (): LoadState => ({ status: 'ok', everLoaded: true, reason: null });

function render(Page: ComponentType, hasInvoice: boolean | undefined = true) {
  const client = new QueryClient();
  if (hasInvoice !== undefined) {
    client.setQueryData([...FIRST_INVOICE_QUERY_KEY, activeCompanyId()], hasInvoice);
  }
  try {
    return renderToStaticMarkup(
      <QueryClientProvider client={client}>
        <StaticRouter location="/"><Page /></StaticRouter>
      </QueryClientProvider>,
    );
  } finally {
    client.clear();
  }
}

type PageCase = {
  name: string;
  Page: ComponentType;
  what: string;
  title: string;
  /** Texts and controls the page shows once loaded, and a failed load must not show. */
  gone: string[];
  /** What the filters are, kept when a change fails. */
  filters: string[];
  /** The page shows its first-bill block before it requests anything, so a failed load never meets first run. */
  gated?: boolean;
};

const pages: PageCase[] = [
  {
    name: 'Dashboard',
    Page: DashboardPage,
    what: LOAD_FAILED_WHAT.dashboard,
    title: 'Operations dashboard',
    gone: ['active sales invoice', 'awaiting payment', 'received this month', 'Backend synced', 'No invoices yet', 'Create Invoice', 'No inventory rows yet'],
    filters: [],
  },
  {
    name: 'Ledgers',
    Page: LedgersPage,
    what: LOAD_FAILED_WHAT.ledgers,
    title: 'Ledger master',
    gone: ['ledgers listed', 'No customers or suppliers yet', 'Add your first customer', 'Export CSV', 'Create ledger', 'No ledgers match', 'Showing'],
    filters: ['id="ledger-search"', 'id="ledger-sort"'],
  },
  {
    name: 'Dues',
    Page: InvoiceDuesPage,
    what: LOAD_FAILED_WHAT.dues,
    title: '>Dues</h1>',
    gone: ['0 invoices', '₹0.00', 'No invoices match your due filters', 'Visible outstanding', 'Export CSV', 'Send reminders to all', 'No bills yet', 'Finish your first bill', 'Page 1 of'],
    filters: ['id="dues-search"', 'id="dues-ledger"', 'aria-label="Due window"'],
  },
  {
    name: 'Credit / Debit Notes',
    Page: CreditNotesPage,
    what: LOAD_FAILED_WHAT.creditNotes,
    title: 'Credit / Debit Notes',
    gone: ['All (0)', 'No credit notes yet', 'New credit note', 'Export CSV', 'No bills yet', 'Finish your first bill', 'Nothing matches these filters'],
    filters: ['id="credit-note-search"', 'aria-label="Filter by status"'],
  },
  {
    name: 'Day Book',
    Page: DayBookPage,
    what: LOAD_FAILED_WHAT.dayBook,
    title: 'Day book',
    gone: ['0 vouchers', '₹0.00', 'No vouchers found', 'No vouchers match', 'Period debit', 'Period credit', 'Export PDF', 'No bills yet', 'Finish your first bill'],
    filters: ['id="day-book-from"', 'id="day-book-to"', 'id="day-book-voucher-type"', 'id="day-book-search"'],
  },
  {
    name: 'Cash & Bank',
    Page: CashBankPage,
    what: LOAD_FAILED_WHAT.cashBank,
    title: 'Cash &amp; Bank',
    gone: ['0 entries', '₹0.00', 'No entries found', 'Available balance', 'Opening balance', 'Manage Account', 'Add Entry', 'No bills yet', 'Finish your first bill'],
    filters: ['id="cash-bank-account"', 'id="cash-bank-from"', 'id="cash-bank-to"'],
  },
  {
    name: 'Tax ledger',
    Page: TaxLedgerPage,
    what: LOAD_FAILED_WHAT.taxLedger,
    title: '>Tax ledger</h1>',
    gone: ['0 rows', '₹0.00', 'No tax entries found', 'Period totals', 'GST payable', 'Taxable value', 'GSTR-1 filing', 'Export PDF'],
    filters: ['id="tax-ledger-from"', 'id="tax-ledger-to"', 'id="tax-ledger-voucher-type"', 'id="tax-ledger-gst-rate"'],
    gated: true,
  },
  {
    name: 'TDS',
    Page: TdsReportPage,
    what: LOAD_FAILED_WHAT.tds,
    title: '>TDS</h1>',
    gone: ['0 rows', '₹0.00', 'No TDS recorded', 'TDS receivable', 'Export CSV', 'No bills yet', 'Finish your first bill'],
    filters: ['id="tds-tax-year"', 'id="tds-quarter"', 'aria-label="TDS report"'],
  },
];

beforeEach(() => {
  status = { status: 'loading', everLoaded: false, reason: null };
});

describe.each(pages)('$name when the server does not answer (issue 1778)', ({ Page, what, title, gone, filters, gated }) => {
  it('case 1, the first load fails: the title and one message with Try again, nothing else', () => {
    for (const hasInvoice of gated ? [true] : [true, false, undefined]) {
      status = firstLoadFailed();
      const html = render(Page, hasInvoice);
      expect(html).toContain(title);
      expect(html).toContain(loadFailedMessage(what));
      expect(html).toContain('role="alert"');
      expect(html.match(/>Try again<\/button>/g)).toHaveLength(1);
      expect(html).not.toContain('toast');
      for (const text of gone) expect(html).not.toContain(text);
      for (const filter of filters) expect(html).not.toContain(filter);
      expect(html).not.toMatch(/<input|<select/);
    }
  });

  it("shows the server's own text in place of the internet advice", () => {
    status = firstLoadFailed('You do not have permission to view this.');
    const html = render(Page);
    expect(html).toContain(loadFailedMessage(what, 'You do not have permission to view this.'));
    expect(html).not.toContain('Check your internet');
  });

  it('case 2, a change fails: the filters stay, the message replaces the list, the totals are gone', () => {
    status = changeFailed();
    const html = render(Page);
    expect(html).toContain(loadFailedMessage(what));
    expect(html.match(/>Try again<\/button>/g)).toHaveLength(1);
    for (const text of gone.filter((g) => !['Create ledger', 'New credit note', 'Send reminders to all', 'Export CSV', 'Export PDF', 'Manage Account', 'GSTR-1 filing', 'TDS receivable'].includes(g))) {
      expect(html).not.toContain(text);
    }
    for (const filter of filters) expect(html).toContain(filter);
  });

  it('case 3, a background refresh fails: no message, the page as it was', () => {
    status = refreshFailed();
    const html = render(Page);
    expect(html).not.toContain('could not be loaded');
    expect(html).not.toContain('>Try again<');
    expect(html).toContain(title);
  });

  it('while Try again loads, shows the usual loading state and no message', () => {
    status = { status: 'loading', everLoaded: false, reason: null };
    const html = render(Page);
    expect(html).not.toContain('could not be loaded');
  });

  it.skipIf(gated)('a failed load is not first run: the message wins over the first-bill block', () => {
    status = changeFailed();
    const html = render(Page, false);
    expect(html).toContain('could not be loaded');
    expect(html).not.toContain('No bills yet');
  });
});

describe('Credit / Debit Notes list', () => {
  const note: CreditNote = {
    id: 1,
    credit_note_number: 'CN-1',
    ledger_id: 1,
    financial_year_id: null,
    credit_note_type: 'return',
    direction: 'outward',
    supplier_credit_note_number: null,
    supplier_credit_note_date: null,
    credit_note_date: '2026-11-01',
    reason: null,
    status: 'active',
    taxable_amount: 100,
    cgst_amount: 9,
    sgst_amount: 9,
    igst_amount: 0,
    total_amount: 118,
    created_at: '2026-11-01T00:00:00Z',
    cancelled_at: null,
    invoice_ids: [5],
    items: [],
  };
  const list = (props: Partial<Parameters<typeof CreditNotesList>[0]>) =>
    renderToStaticMarkup(
      <CreditNotesList
        notes={[note]}
        ledgers={[{ id: 1, name: 'Asha Stores' }]}
        invoices={[{ id: 5, invoice_number: 'INV-5' }]}
        currencyCode="INR"
        highlightId={null}
        loading={false}
        hasFilters={false}
        page={1}
        totalPages={1}
        total={1}
        pageSize={20}
        onPageChange={() => {}}
        onView={() => {}}
        onNew={() => {}}
        {...props}
      />,
    );

  it('case 2: the message replaces the rows and the pager', () => {
    const html = list({ failed: true, onRetry: () => {} });
    expect(html).toContain(loadFailedMessage(LOAD_FAILED_WHAT.creditNotes));
    expect(html).not.toContain('CN-1');
    expect(html).not.toContain('118.00');
    expect(html).not.toContain('No credit notes yet');
    expect(html).not.toContain('New credit note');
    expect(html).not.toContain('Showing');
  });

  it('case 3: rows stay when the list did not fail', () => {
    const html = list({ failed: false });
    expect(html).toContain('CN-1');
    expect(html).not.toContain('could not be loaded');
  });
});
