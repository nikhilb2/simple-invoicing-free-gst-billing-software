import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import SalesByPersonPage, {
  BillStatusChips,
  PersonBillsList,
  ReportActions,
  ReportEmailMissingNote,
  SalesSummaryTable,
} from './SalesByPersonPage';
import { reportEmailCanSendTo } from '../features/salesPersons/report';
import { ReportRecipientNote } from '../components/ShareModal';
import type { PersonBill, SalesSummaryRow } from '../features/salesPersons/report';

vi.mock('../store/useAuthStore', () => ({
  useAuthStore: {
    getState: () => ({ token: null, logout: vi.fn() }),
  },
}));

vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ companyRole: 'admin', userRole: 'admin' }) }));
vi.mock('../context/FYContext', () => ({
  useFY: () => ({ activeFY: { start_date: '2026-04-01', end_date: '2027-03-31' } }),
}));

function page(search: string) {
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[`/reports/sales-by-person${search}`]}>
        <SalesByPersonPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const row = (id: number | null, name: string | null, active: boolean | null, bills: number, billed: number, received: number): SalesSummaryRow => ({
  sales_person_id: id, name, is_active: active, bills, billed, credit_notes: 0, received, tds: 0, balance: billed - received,
});

const rows = [
  row(null, null, null, 2, 13157, 1156.4),
  row(3, 'Imran', false, 1, 9569.8, 3827.92),
  row(1, 'Ravi', true, 5, 37488.6, 10861.9),
];
const totals = { bills: 8, billed: 60215.4, credit_notes: 0, received: 15846.22, tds: 0, balance: 44369.18 };

const bill = (id: number, status: string, amount: number, received: number): PersonBill => ({
  invoice_id: id, invoice_number: `INV-2026-00${id}`, invoice_date: '2026-11-21T00:00:00', ledger_id: 7, ledger_name: 'Patel Traders',
  total_amount: amount, credit_notes: 0, received, tds: 0, balance: amount - received, payment_status: status,
});
const bills = [bill(1, 'unpaid', 15340, 0), bill(2, 'paid', 6997.4, 6997.4), bill(3, 'partial', 6832.2, 3416.1)];
const billTotals = { bills: 3, billed: 29169.6, credit_notes: 0, received: 10413.5, tds: 0, balance: 18756.1 };

function summary(narrow: boolean) {
  return renderToStaticMarkup(
    <MemoryRouter>
      <SalesSummaryTable rows={rows} totals={totals} currencyCode="INR" narrow={narrow} onSeeBills={() => {}} />
    </MemoryRouter>,
  );
}

function personBills(narrow: boolean, canRecord = true) {
  return renderToStaticMarkup(
    <MemoryRouter>
      <PersonBillsList bills={bills} totals={billTotals} currencyCode="INR" narrow={narrow} canRecord={canRecord} onRecordPayment={() => {}} />
    </MemoryRouter>,
  );
}

const texts = (html: string, tag: string) =>
  [...html.matchAll(new RegExp(`<${tag}[^>]*>(.*?)</${tag}>`, 'g'))].map((match) => match[1].replace(/<[^>]+>/g, ''));

describe('All sales persons table', () => {
  it('has the columns, rows in order, a See bills button on each and a Total row', () => {
    const html = summary(false);
    expect(html).toContain('invoice-feed-table');
    expect(texts(html, 'th').slice(0, 5)).toEqual(['Sales person', 'Bills', 'Billed', 'Received', 'Still due']);
    const names = [...html.matchAll(/<tr[^>]*><td>(.*?)<\/td>/g)].map((match) => match[1].replace(/<[^>]+>/g, ''));
    expect(names).toEqual(['Ravi', 'Imran (removed)', 'No sales person', 'Total']);
    expect(html.match(/See bills/g)).toHaveLength(3);
    expect(html).toContain('<span class="muted-text">No sales person</span>');
    expect(html).toContain('₹60,215.40');
  });

  it('is cards on a phone, with no sideways table', () => {
    const html = summary(true);
    expect(html).not.toContain('<table');
    expect(html).toContain('<strong>Imran</strong><span class="muted-text"> (removed)</span>');
    expect(html.match(/See bills/g)).toHaveLength(3);
  });
});

describe('One person’s bills', () => {
  it('has the columns, the Dashboard chips, the bill link and a Total row over all bills', () => {
    const html = personBills(false);
    expect(texts(html, 'th').slice(0, 7)).toEqual(['Bill', 'Date', 'Customer', 'Amount', 'Received', 'Still due', 'Status']);
    expect(html).toContain('status-chip status-chip--error">Unpaid');
    expect(html).toContain('status-chip status-chip--success">Paid');
    expect(html).toContain('status-chip status-chip--pending">Part paid');
    expect(html).toContain('href="/invoices-view?invoice_id=1"');
    expect(html).toContain('href="/ledgers/7"');
    expect(html).toContain('Total · 3 bills');
    expect(html).toContain('21-11-2026');
  });

  it('offers Payment received on Unpaid and Part paid bills only, as on Dues', () => {
    const html = personBills(false);
    expect(html.match(/>Payment received</g)).toHaveLength(2);
    expect(html).toContain('button button--secondary button--small');
    expect(html).not.toContain('Payment received for invoice INV-2026-002');
  });

  it('hides Payment received from people who can’t record payments', () => {
    expect(personBills(false, false)).not.toContain('Payment received');
    expect(personBills(true, false)).not.toContain('Payment received');
  });

  it('is Dues-like cards on a phone', () => {
    const html = personBills(true);
    expect(html).not.toContain('<table');
    expect(html).toContain('₹15,340.00 due');
    expect(html).toContain('Bill ₹15,340.00<');
    expect(html).toContain('Bill ₹6,832.20 · <span class="sales-person-card__nowrap">₹3,416.10 received</span>');
    expect(html).toContain('Paid in full');
    expect(html.match(/>Payment received</g)).toHaveLength(2);
  });
});

describe('From after To', () => {
  it('shows a field error under To, with aria-invalid, min and max, and no panel error', () => {
    const html = page('?from=2026-11-30&to=2026-11-01');
    expect(html).toContain('Pick a To date on or after the From date.');
    expect(html).toContain('class="field-error field-error--block"');
    expect(html).toMatch(/id="sales-report-to"[^>]*aria-invalid="true"/);
    expect(html).toMatch(/id="sales-report-to"[^>]*min="2026-11-30"/);
    expect(html).toMatch(/id="sales-report-from"[^>]*max="2026-11-01"/);
    expect(html).not.toContain('Couldn’t load sales');
    expect(html).not.toContain('Loading sales');
  });

  it('shows no error for a good range', () => {
    const html = page('?from=2026-11-01&to=2026-11-30');
    expect(html).not.toContain('Pick a To date');
    expect(html).not.toContain('aria-invalid');
  });
});

describe('Phone cards wording', () => {
  it('keeps "received" with its amount on one line and writes Billed on the Total card', () => {
    const html = personBills(true);
    expect(html).toContain('<span class="sales-person-card__nowrap">₹3,416.10 received</span>');
    expect(html).toContain('Billed ₹29,169.60 · ₹10,413.50 received');
  });
});

describe('All / Paid / Unpaid chips', () => {
  it('are the Due window chips, with the chosen one pressed', () => {
    const html = renderToStaticMarkup(<BillStatusChips value="unpaid" onChange={() => {}} />);
    expect(html).toContain('<div class="scope-presets sales-person-report__status" role="group" aria-label="Show bills">');
    expect(texts(html, 'button')).toEqual(['All', 'Paid', 'Unpaid']);
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(1);
    expect(html).toContain('class="scope-preset scope-preset--on" aria-pressed="true">Unpaid');
  });

  it('show on the page in the result panel, with the address’s chip on', () => {
    const html = page('?from=2026-12-01&to=2026-12-07&status=paid');
    expect(html).toContain('aria-label="Show bills"');
    expect(html).toContain('class="scope-preset scope-preset--on" aria-pressed="true">Paid');
    expect(html.indexOf('sales-person-report__panel')).toBeLessThan(html.indexOf('aria-label="Show bills"'));
  });

  it('start on All', () => {
    const html = page('?from=2026-12-01&to=2026-12-07');
    expect(html).toContain('class="scope-preset scope-preset--on" aria-pressed="true">All');
  });

  it('are hidden while From is after To', () => {
    expect(page('?from=2026-12-07&to=2026-12-01&status=paid')).not.toContain('aria-label="Show bills"');
  });
});

describe('Export PDF and Export CSV buttons', () => {
  const actions = (downloading: 'pdf' | 'csv' | null, disabled = false) =>
    renderToStaticMarkup(<ReportActions downloading={downloading} disabled={disabled} onExportPdf={() => {}} onExportCsv={() => {}} />);

  it('are small ghost buttons with their icons, PDF first, in the actions box', () => {
    const html = actions(null);
    expect(html).toContain('<div class="sales-person-report__actions">');
    expect(html.match(/class="button button--ghost button--small"/g)).toHaveLength(2);
    expect(html).toContain('lucide-download');
    expect(html).toContain('lucide-file-spreadsheet');
    expect(texts(html, 'button')).toEqual(['Export PDF', 'Export CSV']);
    expect(html).not.toContain('disabled');
  });

  it('say Downloading… on the clicked one and are all off while busy', () => {
    const pdf = actions('pdf');
    expect(texts(pdf, 'button')).toEqual(['Downloading…', 'Export CSV']);
    expect(pdf.match(/disabled=""/g)).toHaveLength(2);
    expect(pdf.match(/aria-busy="true"/g)).toHaveLength(1);
    expect(texts(actions('csv'), 'button')).toEqual(['Export PDF', 'Downloading…']);
  });

  it('are off when there is nothing to export', () => {
    expect(actions(null, true).match(/disabled=""/g)).toHaveLength(2);
  });

  it('sit in the result panel after the chips, and are off until the report has loaded', () => {
    const html = page('?from=2026-12-01&to=2026-12-07&person=4&status=unpaid');
    expect(html.indexOf('aria-label="Show bills"')).toBeLessThan(html.indexOf('sales-person-report__actions'));
    expect(html).toMatch(/<button type="button" class="button button--ghost button--small" disabled="">.*Export PDF<\/button>/);
    expect(html).toMatch(/disabled="">.*Export CSV<\/button>/);
    // An admin looking at one person also gets Share, first, and off until loaded too.
    expect(html).toMatch(/<div class="sales-person-report__actions"><button type="button" class="button button--primary button--small" disabled="">.*Share<\/button>/);
  });
});

describe('Share button', () => {
  const actions = (onShare?: () => void) =>
    renderToStaticMarkup(<ReportActions downloading={null} disabled={false} onExportPdf={() => {}} onExportCsv={() => {}} onShare={onShare} />);

  it('is the primary button, first, with the share icon, when a share is possible', () => {
    const html = actions(() => {});
    expect(texts(html, 'button')).toEqual(['Share', 'Export PDF', 'Export CSV']);
    expect(html).toContain('class="button button--primary button--small"');
    expect(html).toContain('lucide-share2');
  });

  it('is not there for staff, or without one person picked (no onShare)', () => {
    expect(texts(actions(undefined), 'button')).toEqual(['Export PDF', 'Export CSV']);
  });

  it('has a Public links button beside it, never disabled, only when given', () => {
    const html = renderToStaticMarkup(<ReportActions downloading={null} disabled onExportPdf={() => {}} onExportCsv={() => {}} onShare={() => {}} onShowLinks={() => {}} />);
    expect(texts(html, 'button')).toEqual(['Share', 'Public links', 'Export PDF', 'Export CSV']);
    expect(html.match(/disabled=""/g)).toHaveLength(3);
    expect(texts(actions(() => {}), 'button')).not.toContain('Public links');
  });

  it('is off while there is nothing to share', () => {
    const html = renderToStaticMarkup(<ReportActions downloading={null} disabled onExportPdf={() => {}} onExportCsv={() => {}} onShare={() => {}} />);
    expect(html.match(/disabled=""/g)).toHaveLength(3);
  });

  it('is off while an export is downloading', () => {
    const html = renderToStaticMarkup(<ReportActions downloading="pdf" disabled={false} onExportPdf={() => {}} onExportCsv={() => {}} onShare={() => {}} />);
    expect(html.match(/disabled=""/g)).toHaveLength(3);
  });
});

describe('Email PDF button', () => {
  const actions = (props: { onEmail?: () => void; disabled?: boolean; downloading?: 'pdf' | 'csv' | null }) =>
    renderToStaticMarkup(
      <ReportActions
        downloading={props.downloading ?? null}
        disabled={props.disabled ?? false}
        onExportPdf={() => {}}
        onExportCsv={() => {}}
        onShare={() => {}}
        onEmail={props.onEmail}
      />,
    );

  it('sits right after Share, a secondary button with the mail icon', () => {
    const html = actions({ onEmail: () => {} });
    expect(texts(html, 'button')).toEqual(['Share', 'Email PDF', 'Export PDF', 'Export CSV']);
    expect(html).toMatch(/<button type="button" class="button button--secondary button--small"><svg[^>]*lucide-mail[^>]*>.*<\/svg>Email PDF<\/button>/);
  });

  it('is not there for staff, or without one person picked (no onEmail)', () => {
    expect(texts(actions({}), 'button')).toEqual(['Share', 'Export PDF', 'Export CSV']);
  });

  it('is off with nothing to send, and while an export is downloading', () => {
    expect(actions({ onEmail: () => {}, disabled: true }).match(/disabled=""/g)).toHaveLength(4);
    expect(actions({ onEmail: () => {}, downloading: 'csv' }).match(/disabled=""/g)).toHaveLength(4);
  });

  it('shows on the page for an admin looking at one person, not on all persons', () => {
    expect(page('?from=2026-12-01&to=2026-12-07&person=4&status=unpaid')).toContain('Email PDF');
    expect(page('?from=2026-12-01&to=2026-12-07&person=none')).not.toContain('Email PDF');
    expect(page('?from=2026-12-01&to=2026-12-07')).not.toContain('Email PDF');
  });
});

describe('the email dialog for a sales person', () => {
  it('with no email saved, says so and links to Settings', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <ReportEmailMissingNote name="Ravi Kumar" />
      </MemoryRouter>,
    );
    expect(html).toBe(
      'Ravi Kumar has no email saved. Type one here, or <a class="link-button" href="/settings/sales-persons">add it in Settings</a>.',
    );
  });

  it('keeps Send Email off until To is a whole address', () => {
    expect(reportEmailCanSendTo('')).toBe(false);
    expect(reportEmailCanSendTo('   ')).toBe(false);
    expect(reportEmailCanSendTo('ravi@gmail')).toBe(false);
    expect(reportEmailCanSendTo('ravi kumar@example.com')).toBe(false);
    expect(reportEmailCanSendTo(' ravi.kumar@example.com ')).toBe(true);
  });
});

describe('the share dialog line for a sales person', () => {
  const note = (phone: string | null, number: string | null) =>
    renderToStaticMarkup(
      <MemoryRouter>
        <ReportRecipientNote name="Ravi Kumar" phone={phone} whatsAppNumber={number} settingsPath="/settings/sales-persons" />
      </MemoryRouter>,
    );

  it('says whose WhatsApp opens, with the number kept together', () => {
    expect(note('98000 00001', '919800000001')).toContain('WhatsApp will open to Ravi Kumar, +91\u00a098000\u00a000001.');
  });

  it('with no phone, says so and offers Add phone number', () => {
    const html = note(null, null);
    expect(html).toContain('Ravi Kumar has no phone number saved. WhatsApp will ask you to choose a contact.');
    expect(html).toContain('href="/settings/sales-persons"');
    expect(html).toContain('Add phone number');
  });

  it('with a phone that cannot be used, says no usable phone', () => {
    expect(note('12345', null)).toContain('Ravi Kumar has no usable phone number saved.');
  });
});
