import { expect, test } from '@playwright/test';

test('tax ledger dates and references stay on one line as phone rows are recycled', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    localStorage.setItem('token', 'fixture-token');
    localStorage.setItem('active_company_id', '1');
  });
  const entries = Array.from({ length: 90 }, (_, i) => ({
    entry_id: i + 1, entry_type: 'invoice', date: '2026-12-05',
    voucher_type: 'sales', source_voucher_type: 'sales', gst_rate: 0, taxable_amount: 100,
    reference_number: `INV-2026-${String(i + 1).padStart(3, '0')}`,
    ledger_name: 'Example Company Local Supplies', gst_excluded: false,
  }));
  // Exercise the real routed ledger and virtualizer without creating any bills.
  // By pathname: a '**/api/**' glob also catches the dev server's /src/api/client.ts module.
  await page.route((url) => url.pathname.startsWith('/api/'), async (route) => {
    const data: Record<string, unknown> = {
      '/api/auth/me': { id: 1, active_company_id: 1, role: 'admin', company_role: 'admin', first_invoice_tour_status: 'completed' },
      '/api/company/': { id: 1, name: 'Example Company', currency_code: 'INR' },
      '/api/invoices/': { items: [], total: entries.length },
      '/api/ledgers/tax-ledger/': { entries },
    };
    await route.fulfill({ json: data[new URL(route.request().url()).pathname] ?? [] });
  });

  await page.goto('/tax-ledger');
  const table = page.getByRole('table', { name: 'Tax ledger entries' });
  const box = page.locator('.tax-ledger-scroll');
  const rows = table.locator('tbody tr').filter({ has: page.getByText(/^INV-2026-/) });
  const identifiersFit = () => rows.evaluateAll((rendered) => rendered.length > 0 && rendered.every((row) =>
    Array.from(row.querySelectorAll('td')).slice(0, 2).every((cell) => {
      const range = document.createRange();
      range.selectNodeContents(cell.firstElementChild ?? cell);
      return new Set(Array.from(range.getClientRects(), (rect) => Math.round(rect.top))).size === 1;
    }),
  ));

  await expect(table.getByText('INV-2026-001')).toBeVisible();
  await expect(rows.first().locator('td').first()).toHaveText('05-12-2026');
  await expect.poll(identifiersFit).toBe(true);
  await expect(table.getByText('INV-2026-090')).toHaveCount(0);

  await box.evaluate((el) => { el.scrollTop = el.scrollHeight; });
  await expect(table.getByText('INV-2026-090')).toBeAttached();
  await expect(table.getByText('INV-2026-001')).toHaveCount(0);
  await expect.poll(identifiersFit).toBe(true);

  await box.evaluate((el) => { el.scrollLeft = 120; });
  await expect.poll(() => box.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});
