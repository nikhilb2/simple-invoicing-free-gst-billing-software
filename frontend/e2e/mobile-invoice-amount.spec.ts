import { test, expect, type Page } from '@playwright/test';
import { selectComboboxOption } from './fixtures';

const product = {
  id: 1, sku: 'WHOLESALE-1', name: 'Wholesale item', price: 840, gst_rate: 5,
  unit: 'Pieces', allow_decimal: false, maintain_inventory: false, track_serials: false,
};
const ledger = { id: 1, name: 'Wholesale customer', address: '1 Test Street' };
const emptyPage = { items: [], total: 0, total_pages: 1 };

async function loadComposer(page: Page, theme: string, path = '/invoices') {
  // Use the actual routed composer and styles, but don't create or edit a bill.
  await page.addInitScript(({ theme }) => {
    localStorage.setItem('token', 'fixture-token');
    localStorage.setItem('active_company_id', '1');
    localStorage.setItem('theme', theme);
  }, { theme });
  await page.route((url) => url.pathname.startsWith('/api/'), async (route) => {
    const url = new URL(route.request().url());
    const payloads: Record<string, unknown> = {
      '/api/auth/me': { role: 'admin', company_role: 'admin', active_company_id: 1, first_invoice_tour_status: 'completed' },
      '/api/company/': { id: 1, name: 'Sample company', address: '1 Test Street', currency_code: 'INR', gst: '27AAPFU0939F1ZV' },
      '/api/products/': { ...emptyPage, items: [product], total: 1 },
      '/api/ledgers/': { ...emptyPage, items: [ledger], total: 1 },
      '/api/ledgers/1': ledger,
      '/api/invoices/': { ...emptyPage, total: 1 },
      '/api/invoices/due-to-repeat': emptyPage,
      '/api/ledgers/1/statement': { entries: [], opening_balance: 0, closing_balance: 0, period_debit: 0, period_credit: 0 },
      '/api/shortcuts/': { shortcuts: [] },
    };
    await route.fulfill({ json: payloads[url.pathname] ?? [] });
  });
  await page.goto(path, { waitUntil: 'domcontentloaded' });
  await page.locator('html').evaluate((html, theme) => html.setAttribute('data-theme', theme), theme);
}

for (const [width, height, theme, qty, price, amount, small] of [
  [390, 844, 'light', '100', '25000', '₹26,25,000.00', false],
  [390, 844, 'dark', '1000', '99999', '₹10,49,98,950.00', false],
  [320, 568, 'dark', '1000', '99999', '₹10,49,98,950.00', false],
  [390, 844, 'light', '3', '840', '₹2,646.00', true],
] as const) {
  test(`invoice line ${width}px ${theme} ${amount} keeps money away from Remove`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await loadComposer(page, theme);
    const item = page.getByRole('combobox', { name: 'Item 1', exact: true });
    await selectComboboxOption(page, (await item.getAttribute('id'))!, product.name);
    const line = page.locator('.composer-line').first();
    await line.locator('[id^="invoice-quantity-"]').fill(qty);
    await line.locator('[id^="invoice-price-"]').fill(price);
    const remove = line.getByRole('button', { name: 'Clear line item 1', exact: true });
    const value = line.locator('.line-item__amount strong');
    await expect(value).toHaveText(amount);
    await expect(line.locator('.line-item__gst')).toHaveText('GST 5%');

    const [itemBox, deleteBox, priceBox, toggleBox] = await Promise.all([
      item.boundingBox(), remove.boundingBox(), value.boundingBox(),
      line.getByRole('button', { name: 'Discount or note, line 1' }).boundingBox(),
    ]);
    expect(deleteBox).toMatchObject({ width: 44, height: 44 });
    expect(Math.abs(deleteBox!.y - itemBox!.y)).toBeLessThan(3);
    expect(deleteBox!.x - itemBox!.x - itemBox!.width).toBeGreaterThanOrEqual(11);
    expect(priceBox!.y).toBeGreaterThan(deleteBox!.y + deleteBox!.height);
    if (small) expect(priceBox!.y).toBeLessThan(toggleBox!.y + toggleBox!.height);

    const overflow = await page.evaluate(() => {
      const outside = [...document.querySelectorAll('.composer-totals__value, .line-item__amount strong')]
        .some((node) => {
          const { left, right } = node.getBoundingClientRect();
          return left < 0 || right > document.documentElement.clientWidth;
        });
      return { outside, horizontal: document.documentElement.scrollWidth > innerWidth };
    });
    expect(overflow).toEqual({ outside: false, horizontal: false });
    await item.focus();
    await page.keyboard.press('Tab');
    await expect(remove).toBeFocused();
  });
}

test('desktop preserves the original separate Remove column', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await loadComposer(page, 'light');
  const line = page.locator('.composer-line').first();
  const remove = line.getByRole('button', { name: 'Clear line item 1', exact: true });
  await expect(line.locator('.line-item__remove-phone')).toBeHidden();
  await expect(line.locator('.line-item__footer').getByRole('button', { name: 'Clear line item 1' })).toBeVisible();
  expect((await remove.boundingBox())!.x).toBeGreaterThan((await line.locator('.line-item__amount').boundingBox())!.x);
});

for (const width of [390, 1440]) {
  test(`removes the last invoice line at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await loadComposer(page, 'light');
    await page.getByRole('button', { name: 'Add line item', exact: true }).click();
    const lineItems = page.locator('.line-item');
    await expect(lineItems).toHaveCount(2);
    await lineItems.last().getByRole('button', { name: /^Remove line item \d+$/ }).click();
    await expect(lineItems).toHaveCount(1);
  });
}

test('the ledger invoice modal also keeps the amount apart from Remove at 320px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await loadComposer(page, 'light', '/ledgers/1');
  await page.getByRole('button', { name: 'More ledger actions' }).click();
  await page.getByRole('menuitem', { name: 'Create Invoice', exact: true }).click();
  const modal = page.getByRole('dialog', { name: 'Create invoice', exact: true });
  const item = modal.getByRole('combobox', { name: 'Line 1', exact: true });
  await selectComboboxOption(page, (await item.getAttribute('id'))!, product.name);
  await modal.locator('[id^="modal-inv-qty-"]').first().fill('1000');
  await modal.locator('[id^="modal-inv-price-"]').first().fill('99999');
  const remove = modal.getByRole('button', { name: 'Clear line item 1', exact: true });
  const value = modal.locator('.line-item__price-value');
  await expect(value).toHaveText('₹10,49,98,950.00');
  const [itemBox, removeBox, totalBox] = await Promise.all([item.boundingBox(), remove.boundingBox(), value.boundingBox()]);
  expect(removeBox).toMatchObject({ width: 44, height: 44 });
  expect(removeBox!.x).toBeGreaterThanOrEqual(itemBox!.x + itemBox!.width);
  expect(totalBox!.y).toBeGreaterThan(removeBox!.y + removeBox!.height);
  expect(totalBox!.x + totalBox!.width).toBeLessThanOrEqual(320);
  await item.focus();
  await page.keyboard.press('Tab');
  await expect(remove).toBeFocused();
});

for (const [width, height] of [[390, 844], [1440, 900]] as const) {
  for (const ledgerMode of [false, true]) {
    test(`clears the only line in the ${ledgerMode ? 'ledger modal' : 'composer'} at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await loadComposer(page, 'light', ledgerMode ? '/ledgers/1' : '/invoices');
      if (ledgerMode) {
        await page.getByRole('button', { name: 'More ledger actions' }).click();
        await page.getByRole('menuitem', { name: 'Create Invoice', exact: true }).click();
      }
      const line = page.locator(ledgerMode ? '.modal-invoice-line' : '.composer-line').first();
      const item = line.getByRole('combobox').first();
      const clear = line.getByRole('button', { name: 'Clear line item 1', exact: true });
      const qty = line.locator(ledgerMode ? '[id^="modal-inv-qty-"]' : '[id^="invoice-quantity-"]');
      const price = line.locator(ledgerMode ? '[id^="modal-inv-price-"]' : '[id^="invoice-price-"]');
      await selectComboboxOption(page, (await item.getAttribute('id'))!, product.name);
      await qty.fill('3');
      await price.fill('840');
      await expect(clear).toHaveAttribute('title', 'Clear line item 1');
      if (ledgerMode && width === 1440) await expect(clear).toHaveText('Clear');
      await clear.click();
      await expect(item).toBeFocused();
      await expect(item).toHaveValue('');
      await expect(qty).toHaveValue('1');
      await expect(price).toHaveValue('');
      await expect(clear).toBeDisabled();
      await item.fill('Unlisted sample');
      await qty.focus();
      await expect(clear).toBeEnabled();
      await clear.click();
      await expect(item).toBeFocused();
      await expect(item).toHaveValue('');
      await expect(clear).toBeDisabled();
      await expect(line.getByText(/Pick a product from the list/)).toHaveCount(0);
    });
  }
}
