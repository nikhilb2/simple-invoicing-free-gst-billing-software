import { test, expect } from '@playwright/test';
import { openMoreOptions, showVoucherTypeDropdown } from './fixtures';

test.beforeEach(async ({ page }) => {
  // Use synthetic data: these cases verify the composer, not stock writes.
  await page.addInitScript(() => localStorage.setItem('token', 'quotation-stock-fixture'));
  await page.clock.setFixedTime(new Date('2026-03-05T12:00:00Z'));
  const company = { id: 1, name: 'Stock options fixture', currency_code: 'INR', is_active: true };
  const emptyPage = { items: [], total: 0, total_pages: 0 };
  const responses: Record<string, unknown> = {
    '/api/auth/me': { id: 1, email: 'stock@example.test', role: 'admin', active_company_id: 1 },
    '/api/company': company,
    '/api/company/companies': [company],
    '/api/company/companies/capability': { can_create_company: false },
    '/api/financial-years': [
      { id: 1, label: '2025-26', start_date: '2025-04-01', end_date: '2026-03-31', is_active: true },
    ],
    '/api/marketplace/connection': { status: 'disconnected' },
    '/api/company-accounts': [],
    '/api/invoices': emptyPage,
    '/api/invoices/due-to-repeat': emptyPage,
    '/api/products': emptyPage,
    '/api/ledgers': emptyPage,
    '/api/ledgers/1/addresses': [],
    '/api/quotations/1': {
      id: 1, document_type: 'quotation', quotation_number: 'Q-1', ledger_id: 1,
      quotation_date: '2026-03-05', valid_until: null, reference_notes: 'Fixture quotation',
      tax_inclusive: false, apply_round_off: false, shipping_address_id: null, items: [],
    },
  };
  await page.route((url) => url.pathname.startsWith('/api/'), async (route) => {
    const path = new URL(route.request().url()).pathname.replace(/\/$/, '');
    const data = responses[path];
    if (data !== undefined) await route.fulfill({ json: data });
    else await route.fulfill({ status: 404, json: { detail: 'No fixture for this endpoint' } });
  });
});

for (const width of [390, 1440]) {
  test(`stock shortcut follows the document type at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/invoices');
    await showVoucherTypeDropdown(page);
    await openMoreOptions(page);

    const type = page.locator('#invoice-voucher-type');
    const stock = page.getByRole('button', { name: 'Update stock', exact: true });
    await expect(stock).toBeVisible();

    await type.selectOption('quotation');
    await expect(page.getByRole('heading', { name: 'Quotation composer' })).toBeVisible();
    await openMoreOptions(page);
    const panel = page.locator('#invoice-more-options');
    await testInfo.attach('Quotation options', {
      body: await panel.screenshot(), contentType: 'image/png',
    });
    await expect(stock).toHaveCount(0);
    for (const id of ['invoice-reference-notes', 'invoice-shipping-same', 'invoice-apply-round-off', 'invoice-tax-inclusive']) {
      await expect(page.locator('#' + id)).toBeVisible();
    }

    await type.selectOption('sales');
    await openMoreOptions(page);
    await expect(stock).toBeVisible();
    await stock.click();
    await expect(page.getByRole('dialog', { name: 'Update stock' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: 'Update stock' })).toBeHidden();

    await type.selectOption('purchase');
    await openMoreOptions(page);
    await expect(stock).toBeVisible();

    await page.goto('/invoices?new=quotation');
    await expect(page.getByRole('heading', { name: 'Quotation composer' })).toBeVisible();
    await openMoreOptions(page);
    await expect(stock).toHaveCount(0);

    await page.goto('/invoices?edit_quotation=1');
    await expect(page.getByRole('button', { name: 'Update quotation', exact: true })).toBeVisible();
    await openMoreOptions(page);
    await expect(stock).toHaveCount(0);
  });
}
