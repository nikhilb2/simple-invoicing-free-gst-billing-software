import { test, expect, clickNavLink, ensureSalesData } from './fixtures';

// #1778: when the server does not answer, a page says so and offers Try again. It never shows
// zeros or "nothing yet" as if they were real, and Try again brings back the whole page.
const PAGES = [
  { href: '/', title: 'Operations dashboard', what: 'Your dashboard' },
  { href: '/ledgers', title: 'Ledger master', what: 'Your customers and suppliers' },
  { href: '/invoice-dues', title: 'Dues', what: 'Your dues' },
  { href: '/credit-notes', title: 'Credit / Debit Notes', what: 'Your credit notes' },
  { href: '/invoices-view', title: 'Invoice Feed', what: 'Your bills' },
  { href: '/day-book', title: 'Day book', what: 'Your day book' },
  { href: '/cash-bank', title: 'Cash & Bank', what: 'Your cash and bank entries' },
  { href: '/tax-ledger', title: 'Tax ledger', what: 'Your tax ledger' },
  { href: '/tds', title: 'TDS', what: 'Your TDS report' },
  { href: '/analytics', title: 'Analytics', what: 'Your sales report' },
];

test.describe('A page whose first load fails (#1778)', () => {
  test.beforeEach(async ({ authedPage: page }) => {
    await ensureSalesData(page);
  });

  for (const { href, title, what } of PAGES) {
    test(`${title}: one message, no zeros, and Try again loads the page`, async ({ authedPage: page }) => {
      // Start on a page that reads none of this data, so nothing is cached for the next one.
      await page.goto('/settings/shortcuts');
      await expect(page.locator('h1')).toBeVisible();
      await page.route('**/api/**', (route) => route.abort());
      await clickNavLink(page, href);

      const main = page.locator('main');
      const tryAgain = main.getByRole('button', { name: 'Try again' });
      await expect(tryAgain).toBeVisible({ timeout: 20_000 });
      await expect(page.locator('h1')).toContainText(title);
      await expect(main.getByText(`${what} could not be loaded. Check your internet and try again.`)).toBeVisible();
      await expect(main).not.toContainText('₹0.00');
      await expect(page.locator('.toast--error')).toHaveCount(0);

      await page.unroute('**/api/**');
      await tryAgain.click();
      await expect(tryAgain).toHaveCount(0, { timeout: 10_000 });
      await expect(page.locator('.toast--error')).toHaveCount(0);
      await expect(page.locator('.invoice-feed-view__error')).toHaveCount(0);
    });
  }
});

// Acceptance 3: with the vouchers on screen, a period change that fails keeps the filters, replaces the
// rows and the totals with the message, and toasts (the list can be below the screen on a phone).
test.describe('A Day Book period change that fails (#1778)', () => {
  test('keeps the filters, replaces the rows and the totals, and Try again brings the period back', async ({ authedPage: page }) => {
    await ensureSalesData(page);
    await clickNavLink(page, '/day-book');
    await expect(page.getByText('Period debit')).toBeVisible({ timeout: 20_000 });

    await page.route('**/api/**', (route) => route.abort());
    await page.getByRole('button', { name: 'This month' }).click();

    const main = page.locator('main');
    const tryAgain = main.getByRole('button', { name: 'Try again' });
    await expect(tryAgain).toBeVisible({ timeout: 20_000 });
    await expect(main.getByText('Your day book could not be loaded. Check your internet and try again.')).toBeVisible();
    await expect(page.locator('#day-book-from')).toBeVisible();
    await expect(page.locator('#day-book-search')).toBeVisible();
    await expect(main.getByText('Period debit')).toHaveCount(0);
    await expect(main.locator('.register__row')).toHaveCount(0);
    await expect(page.locator('.toast--error')).toBeVisible();

    await page.unroute('**/api/**');
    await tryAgain.click();
    await expect(tryAgain).toHaveCount(0, { timeout: 10_000 });
    await expect(main.getByText('Period debit')).toBeVisible();
  });
});
