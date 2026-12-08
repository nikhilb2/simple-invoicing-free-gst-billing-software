import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { CompanyProfile, SalesPerson } from '../../types/api';
import SalesPersonsPage from './SalesPersonsPage';

vi.hoisted(() => {
  Object.defineProperty(globalThis, 'localStorage', {
    value: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined, clear: () => undefined },
    configurable: true,
  });
});

vi.mock('../../api/client', () => ({
  default: { get: vi.fn(() => new Promise(() => {})), put: vi.fn(), post: vi.fn() },
  getApiErrorMessage: vi.fn(() => 'error'),
}));

/* #1483: Settings › Sales persons, as Naina's mockups show it. */
function page(enabled: boolean, persons: SalesPerson[] = []) {
  const client = new QueryClient();
  client.setQueryData(['company', 'profile'], { id: 1, name: 'Shop', enable_sales_persons: enabled } as CompanyProfile);
  client.setQueryData(['sales-persons', 'all'], persons);
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <SalesPersonsPage />
    </QueryClientProvider>,
  );
}

const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

function expectInOrder(html: string, parts: string[]) {
  let from = 0;
  for (const part of parts) {
    const at = html.indexOf(part, from);
    expect(at, part).toBeGreaterThanOrEqual(0);
    from = at + part.length;
  }
}

describe('Settings › Sales persons', () => {
  it('shows only the on/off panel while off', () => {
    const html = page(false, [{ id: 1, name: 'Ravi', is_active: true }]);
    expectInOrder(text(html), [
      'Settings', 'Sales persons',
      'Pick who made each sale, then see each person’s sales and what is still due.',
      'On / off', 'Sales person on bills', 'Pick a sales person on sales bills',
      'Adds an optional “Sales person” box to sales bills and a “Sales by person” report. Off: both are hidden. Names already on bills are kept.',
    ]);
    expect(html).toContain('type="checkbox"');
    expect(html).not.toContain('checked=""');
    expect(html).toContain('role="status"');
    expect(html).not.toContain('Your team');
    expect(html).not.toContain('Ravi');
  });

  it('shows the list panel while on: add field, rows, then the removed ones', () => {
    const html = page(true, [
      { id: 1, name: 'Ravi', is_active: true },
      { id: 2, name: 'Sunita', is_active: true },
      { id: 3, name: 'Imran', is_active: false },
    ]);
    expect(html).toContain('checked=""');
    expectInOrder(text(html), [
      'Your team', 'Sales persons', 'Add a sales person', 'Only the name is needed. They don’t need a login.',
      'Phone (optional)', 'Email (optional)', 'For sharing their sales report on WhatsApp or email.',
      'Add sales person',
      'Ravi', 'Edit', 'Remove', 'Sunita', 'Edit', 'Remove',
      'Removed · not offered on new bills', 'Imran', 'Old bills keep this name', 'Bring back',
    ]);
    expect(html).toContain('placeholder="Name, e.g. Ravi Kumar"');
    expect(html).not.toContain('Rename');
    expect(html).toContain('aria-label="Edit Ravi"');
    // Add stays off while the name is empty.
    expect(html).toMatch(/<button type="button" class="button button--primary" disabled="">Add sales person<\/button>/);
    expect(html).toContain('class="button-row sales-person-add__actions"');
    expect(html).toContain('sales-person-row sales-person-row--removed');
    expect(html).not.toContain('No sales persons yet');
  });

  it('says there is nobody yet, under the add field', () => {
    const html = page(true, []);
    expectInOrder(text(html), ['Add a sales person', 'No sales persons yet. Add the people who sell for you.']);
    expect(html).not.toContain('Removed · not offered on new bills');
  });

  it('has optional Phone and Email fields with one shared hint (issue 1551)', () => {
    const html = page(true, []);
    const phone = html.match(/<input[^>]*id="sales-person-new-phone"[^>]*>/)?.[0] ?? '';
    const email = html.match(/<input[^>]*id="sales-person-new-email"[^>]*>/)?.[0] ?? '';
    expect(phone).toContain('type="tel"');
    expect(phone).toContain('inputMode="tel"');
    expect(phone).toContain('placeholder="98765 43210"');
    expect(phone).toContain('autoComplete="off"');
    expect(phone).toContain('maxLength="20"');
    expect(phone).toContain('aria-describedby="sales-person-new-contact-hint"');
    expect(phone).not.toContain('aria-invalid');
    expect(email).toContain('type="email"');
    expect(email).toContain('inputMode="email"');
    expect(email).toContain('placeholder="ravi@example.com"');
    expect(email).toContain('autoComplete="off"');
    expect(email).toContain('autoCapitalize="none"');
    expect(email).toContain('spellcheck="false"');
    expect(email).toContain('maxLength="254"');
    expect(email).toContain('aria-describedby="sales-person-new-contact-hint"');
    expect(html).toContain('Phone <span class="field-label__optional">(optional)</span>');
    expect(html).toContain('Email <span class="field-label__optional">(optional)</span>');
    // Side by side on a wide screen: both fields in one .field-grid, the hint under it.
    expect(html).toMatch(/<div class="field-grid"><div class="field"><label for="sales-person-new-phone">.*<\/div><div class="field"><label for="sales-person-new-email">/);
    expect(html).toContain('<small class="field-hint" id="sales-person-new-contact-hint">For sharing their sales report on WhatsApp or email.</small>');
    // Name, then Phone and Email, then the button under them.
    expectInOrder(html, ['id="sales-person-new"', 'id="sales-person-new-phone"', 'id="sales-person-new-email"', 'Add sales person']);
  });

  it('shows each active person’s phone then email on a small line, and nothing for a removed one', () => {
    const html = page(true, [
      { id: 1, name: 'Anita Desai', phone: '98765 43210', email: 'anita.desai@example.com', is_active: true },
      { id: 2, name: 'Imran Shaikh', phone: '91234 56789', email: null, is_active: true },
      { id: 3, name: 'Ravi Kumar', is_active: true },
      { id: 4, name: 'Old Seller', phone: '99999 00000', email: 'old@example.com', is_active: false },
    ]);
    expect(html).toContain(
      '<div class="table-subtext sales-person-row__contact"><span>98765 43210</span><span>anita.desai@example.com</span></div>',
    );
    expect(html).toContain('<div class="table-subtext sales-person-row__contact"><span>91234 56789</span></div>');
    // Markup order in a row: name, Edit, Remove, contact line.
    expectInOrder(text(html), ['Anita Desai', 'Edit', 'Remove', '98765 43210', 'anita.desai@example.com', 'Imran Shaikh']);
    expect(html.match(/class="sales-person-row sales-person-row--contact"/g)).toHaveLength(2);
    // Ravi has neither: a plain one-line row.
    expect(html).toMatch(/<div class="sales-person-row"><div class="sales-person-row__name"><strong>Ravi Kumar<\/strong>/);
    expect(html).not.toContain('99999 00000');
    expect(html).not.toContain('old@example.com');
  });
});
