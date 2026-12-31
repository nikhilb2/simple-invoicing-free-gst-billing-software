import { expect, test } from '@playwright/test';
import type { Ledger, LedgerStatementEntry } from '../src/types/api';

const ledger: Ledger = {
  id: 1,
  name: 'Ravi Stores Wholesale Distribution and Retail',
  address: '', gst: null, pan: null, party_type: 'customer', opening_balance: 0,
  phone_number: null, email: null, website: null, bank_name: null,
  branch_name: null, account_name: null, account_number: null, ifsc_code: null,
};

const entry = (fields: Partial<LedgerStatementEntry>): LedgerStatementEntry => ({
  entry_id: 1, entry_type: 'payment', date: '2026-12-20', voucher_type: 'Receipt',
  reference_number: 'PAY-2026-001', particulars: 'Receipt (cash)', debit: 0,
  credit: 5000, balance: -5000,
  ...fields,
});

for (const width of [390, 1440]) {
  test(`cancel payment identifies the selected receipt at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 844 });
    const origin = new URL(testInfo.project.use.baseURL || 'http://localhost:5173').origin;
    await page.route((url) => url.origin !== origin, (route) => route.abort());
    await page.addInitScript(() => {
      localStorage.setItem('token', 'payment-cancellation-fixture');
      localStorage.setItem('active_company_id', '1');
    });
    const company = { id: 1, name: 'Fixture company', currency_code: 'INR', is_active: true };
    const entries = [
      entry({}),
      entry({
        entry_id: 2, date: '2026-12-24', reference_number: 'PAY-2026-002', credit: 3200,
        balance: -8200, invoice_allocations: [{ invoice_id: 8, invoice_number: 'INV-8', allocated_amount: 3200 }],
      }),
      entry({
        entry_id: 3, date: '2026-12-26', voucher_type: 'Payment', reference_number: null,
        particulars: 'Payment (bank)', debit: 123456.78, credit: 0, balance: 115256.78,
      }),
    ];
    const deletions: string[] = [];
    // Synthetic API layer: no login, database, or actual payment is changed.
    await page.route((url) => url.pathname.startsWith('/api/'), async (route) => {
      const path = new URL(route.request().url()).pathname.replace(/\/$/, '');
      if (route.request().method() === 'DELETE') {
        deletions.push(path);
        return route.fulfill({ status: 204 });
      }
      if (route.request().method() !== 'GET') return route.fulfill({ status: 405 });
      const data: Record<string, unknown> = {
        '/api/auth/me': { id: 1, role: 'admin', company_role: 'admin', active_company_id: 1, first_invoice_tour_status: 'completed' },
        '/api/company': company,
        '/api/company/companies': [company],
        '/api/company/companies/capability': { can_create_company: false },
        '/api/financial-years': [{ id: 1, label: '2026-27', start_date: '2026-04-01', end_date: '2027-03-31', is_active: true }],
        '/api/ledgers/1': ledger,
        '/api/ledgers/1/statement': {
          ledger, from_date: '2026-04-01', to_date: '2027-03-31', opening_balance: 0,
          period_debit: 123456.78, period_credit: 8200, closing_balance: 115256.78,
          entries, fy_label: '2026-27', financial_year_id: 1,
        },
        '/api/products': { items: [], total: 0 },
        '/api/marketplace/connection': { status: 'disconnected' },
      };
      await route.fulfill({ json: data[path] ?? [] });
    });
    await page.goto('/ledgers/1');
    const dialog = page.getByRole('dialog', { name: 'Cancel payment?' });
    const cancelRow = (text: string) => page.locator('.invoice-row', { hasText: text }).getByRole('button', { name: 'Cancel payment', exact: true });
    const open = async (text: string) => {
      await cancelRow(text).click();
      await expect(dialog).toBeVisible();
    };

    await open('PAY-2026-002');
    const screenshot = testInfo.outputPath('selected-receipt.png');
    await page.screenshot({ path: screenshot, animations: 'disabled' });
    await testInfo.attach('Selected receipt', { path: screenshot, contentType: 'image/png' });
    await expect(dialog).toContainText(`₹3,200.00 from ${ledger.name} on 24-12-2026`);
    await expect(dialog).toContainText('Receipt PAY-2026-002');
    await expect(dialog).not.toContainText('PAY-2026-001');
    await expect(dialog).not.toContainText('₹5,000.00');
    await expect(dialog).toContainText('The bills it paid will show as unpaid again.');
    const date = dialog.getByText('24-12-2026', { exact: true });
    await expect(date).toHaveCSS('white-space', 'nowrap');
    const dateLines = await date.evaluate((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return new Set(Array.from(range.getClientRects(), (rect) => Math.round(rect.top))).size;
    });
    expect(dateLines).toBe(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    const panel = await dialog.locator('.modal-panel').boundingBox();
    expect(panel).not.toBeNull();
    expect(panel!.x).toBeGreaterThanOrEqual(0);
    expect(panel!.x + panel!.width).toBeLessThanOrEqual(width);

    await dialog.getByRole('button', { name: 'Keep' }).click();
    await expect(dialog).toBeHidden();
    await open('PAY-2026-001');
    await expect(dialog).toContainText(`₹5,000.00 from ${ledger.name} on 20-12-2026`);
    await expect(dialog).not.toContainText('The bills it paid');
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();

    await open('Payment (bank)');
    await expect(dialog).toContainText(`₹1,23,456.78 to ${ledger.name} on 26-12-2026`);
    await expect(dialog.locator('.table-subtext')).toHaveCount(0);
    await expect(dialog).not.toContainText('The bills it paid');
    await dialog.click({ position: { x: 2, y: 2 } });
    await expect(dialog).toBeHidden();
    expect(deletions).toEqual([]);

    await open('PAY-2026-002');
    await dialog.getByRole('button', { name: 'Cancel Payment', exact: true }).click();
    await expect(dialog).toBeHidden();
    expect(deletions).toEqual(['/api/payments/2']);
  });
}
