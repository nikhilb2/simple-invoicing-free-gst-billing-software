import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import QuotationsTable from './QuotationsTable';
import type { Quotation } from '../types/api';

function quotation(overrides: Partial<Quotation> = {}): Quotation {
  return {
    id: 1,
    document_type: 'quotation',
    quotation_number: 'QT-2026-001',
    status: 'open',
    is_expired: false,
    display_status: 'open',
    quotation_date: '2026-06-01',
    valid_until: '2026-07-01',
    financial_year_id: null,
    ledger_id: 3,
    ledger_name: 'Acme & Sons',
    ledger_address: null,
    ledger_gst: null,
    ledger_phone: null,
    ledger: null,
    company_name: 'Mofna Traders',
    company_gst: null,
    company_currency_code: 'INR',
    shipping_address: null,
    shipping_address_label: null,
    shipping_address_id: null,
    reference_notes: null,
    tax_inclusive: false,
    apply_round_off: false,
    round_off_amount: 0,
    discount_type: null,
    discount_value: null,
    taxable_amount: 200,
    total_tax_amount: 36,
    cgst_amount: 18,
    sgst_amount: 18,
    igst_amount: 0,
    total_amount: 236,
    status_note: null,
    accepted_at: null,
    declined_at: null,
    converted_at: null,
    cancelled_at: null,
    created_at: '2026-06-01T00:00:00',
    updated_at: '2026-06-01T00:00:00',
    items: [],
    converted_invoice_id: null,
    converted_invoice_number: null,
    invoices: [],
    ...overrides,
  };
}

function render(quotations: Quotation[]) {
  return renderToStaticMarkup(
    <MemoryRouter>
      <QuotationsTable quotations={quotations} onOpen={() => {}} onConvert={() => {}} />
    </MemoryRouter>,
  );
}

describe('QuotationsTable', () => {
  it('shows the columns a shop works from', () => {
    const html = render([quotation()]);
    expect(html).toContain('QT-2026-001');
    expect(html).toContain('Quotation');
    expect(html).toContain('Acme &amp; Sons');
    expect(html).toContain('236');
    expect(html).toContain('Open');
  });

  it('names a proforma in full', () => {
    const html = render([quotation({ document_type: 'proforma', quotation_number: 'PI-2026-001' })]);
    expect(html).toContain('Proforma invoice');
    expect(html).toContain('PI-2026-001');
  });

  it('offers conversion only while the document can convert', () => {
    expect(render([quotation()])).toContain('Convert to invoice');
    expect(render([quotation({ status: 'accepted', display_status: 'accepted' })])).toContain('Convert to invoice');
    expect(render([quotation({ status: 'declined', display_status: 'declined' })])).not.toContain('Convert to invoice');
    expect(render([quotation({ status: 'cancelled', display_status: 'cancelled' })])).not.toContain('Convert to invoice');
    expect(render([quotation({ status: 'converted', display_status: 'converted' })])).not.toContain('Convert to invoice');
  });

  it('still offers conversion on an expired document, and marks the date', () => {
    const html = render([quotation({ is_expired: true, display_status: 'expired' })]);
    expect(html).toContain('Convert to invoice');
    expect(html).toContain('Expired');
    expect(html).toContain('error-text');
  });

  it('says so when there is no expiry', () => {
    expect(render([quotation({ valid_until: null })])).toContain('No expiry');
  });

  it('links to the live invoice', () => {
    const html = render([quotation({
      status: 'converted',
      display_status: 'converted',
      converted_invoice_id: 9,
      converted_invoice_number: 'INV-2026-009',
    })]);
    expect(html).toContain('INV-2026-009');
    expect(html).toContain('/invoices-view?search=INV-2026-009');
  });


  it('renders a mobile card with the same data and permitted actions', () => {
    const html = render([
      quotation(),
      quotation({ id: 2, status: 'converted', display_status: 'converted', ledger_name: null,
        valid_until: null, converted_invoice_number: 'INV-2026-009' }),
      quotation({ id: 3, is_expired: true, display_status: 'expired', document_type: 'proforma' }),
    ]);
    const cards = html.split('data-testid="quotations-cards"')[1];
    expect(cards).toBeDefined();
    const open = cards.split('data-testid="quotation-card-1"')[1].split('</article>')[0];
    const converted = cards.split('data-testid="quotation-card-2"')[1].split('</article>')[0];
    const expired = cards.split('data-testid="quotation-card-3"')[1].split('</article>')[0];
    expect(open).toContain('Acme &amp; Sons');
    expect(open).toContain('236');
    expect(open).toContain('Open');
    expect(open).toContain('Valid until');
    expect(open).toContain('>View<');
    expect(open).toContain('>Convert to invoice<');
    expect(converted).toContain('No expiry');
    expect(converted).toContain('/invoices-view?search=INV-2026-009');
    expect(converted).not.toContain('Convert to invoice');
    expect(expired).toContain('Proforma invoice');
    expect(expired).toContain('class="error-text">Expired');
  });

  it('has no payment language anywhere', () => {
    const html = render([quotation()]);
    expect(html).not.toMatch(/Paid|Unpaid|Due|Balance/);
  });

  it('gives the converted bill link a touch-target class', () => {
    const html = render([quotation({
      status: 'converted',
      display_status: 'converted',
      converted_invoice_id: 9,
      converted_invoice_number: 'INV-2026-009',
    })]);
    expect(html).toContain('class="quotation-converted-link"');
  });

  it('keeps phone controls at least 44px on touch screens in styles.css', () => {
    const css = readFileSync(resolve(__dirname, '../styles.css'), 'utf8');
    const touchBlock = css.split('/* ── Touch targets')[1].split('/* ── Settings shell')[0];
    for (const selector of [
      '.sidebar-toggle',
      '.theme-toggle',
      '.sidebar__close',
      '.sidebar__link',
      '.scope-preset',
      '.scope-bar .input',
      '.ledger-card__name',
      '.ledger-chip',
      '.quotation-converted-link',
    ]) {
      expect(touchBlock).toContain(selector);
    }
    expect(touchBlock).toMatch(/\.sidebar-toggle \{[^}]*min-width: 44px;[^}]*min-height: 44px;/);
    expect(touchBlock).toMatch(/\.theme-toggle,\s*\.sidebar__close \{[^}]*min-width: 44px;[^}]*min-height: 44px;/);
    expect(touchBlock).toMatch(/\.sidebar__link \{[^}]*min-height: 44px;/);
    expect(touchBlock).toMatch(/\.scope-preset \{[^}]*min-height: 44px;/);
    expect(touchBlock).toMatch(/\.scope-bar \.input \{[^}]*min-height: 44px;/);
    expect(touchBlock).toMatch(
      /\.ledger-card__name,\s*\.ledger-chip,\s*\.quotation-converted-link \{[^}]*display: inline-flex;[^}]*align-items: center;[^}]*min-height: 44px;/,
    );
    expect(touchBlock).not.toContain('min-height: 40px');
  });

  it('styles .error-text and table-cell .error-text with --danger in styles.css', () => {
    const css = readFileSync(resolve(__dirname, '../styles.css'), 'utf8');
    expect(css).toMatch(/\.error-text,\s*\.invoice-feed-table\s+tbody\s+td\.error-text\s*\{[^}]*color:\s*var\(--danger\);/);
  });
});
