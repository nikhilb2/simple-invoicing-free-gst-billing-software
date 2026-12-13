import type { Page, Route } from '@playwright/test';
import { test, expect, uniqueSku, selectComboboxOption, chooseVoucherType } from './fixtures';

/*
 * #1585. The composer loads one page of 500 products. A bill line whose item is
 * not on that page was left out of Taxable value, GST and Total: a saved bill
 * opened to edit read ₹0.00, and a pick from the item box's server search fell
 * out again when the composer reloaded its data.
 *
 * Seeding 500+ products into the shared e2e company would push the other specs'
 * items off the composer's page, so the page is made to leave the item out
 * instead: the composer's own products request (`page_size=500`) is answered
 * without it. Every other request, the item box's search included, is real.
 */

type Seed = { product: { id: number; name: string }; ledger: { id: number; name: string } };

async function api<T>(page: Page, method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
  return page.evaluate(
    async ({ method, path, body }) => {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      const token = localStorage.getItem('token');
      const companyId = localStorage.getItem('active_company_id');
      if (token) headers.Authorization = `Bearer ${token}`;
      if (companyId) headers['X-Company-Id'] = companyId;
      const response = await fetch(`/api${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
      const text = await response.text();
      if (!response.ok) throw new Error(`${method} /api${path} -> ${response.status} ${text}`);
      return text ? JSON.parse(text) : null;
    },
    { method, path, body },
  );
}

async function seed(page: Page): Promise<Seed> {
  const stamp = uniqueSku();
  const product = await api<{ id: number; name: string }>(page, 'POST', '/products/', {
    sku: `${stamp}-LATE`, name: `Zzz Late item ${stamp}`, price: 1000, gst_rate: 18,
    unit: 'Pieces', allow_decimal: false, maintain_inventory: false,
  });
  const ledger = await api<{ id: number; name: string }>(page, 'POST', '/ledgers/', {
    name: `AA-Late-Cust-${Date.now().toString(36)}`, address: '12 Test Street',
  });
  return { product, ledger };
}

/** The composer's page of products, without `productId`: as if it sorted after the 500th. */
async function leaveOffComposerPage(page: Page, productId: number) {
  await page.route(
    (url) => url.pathname === '/api/products/' && url.searchParams.get('page_size') === '500',
    async (route: Route) => {
      const response = await route.fetch();
      const body = await response.json();
      body.items = body.items.filter((item: { id: number }) => item.id !== productId);
      await route.fulfill({ response, json: body });
    },
  );
}

/**
 * Opens a saved bill, quotation or challan in the composer and waits until its first line shows
 * the item. The item is off the composer's page, so it shows only after a chain of requests:
 * the composer's data, the document, then the item by id (#1585). Only the item box's input
 * counts: while the page holds no products, Line 1 is the "add first item" button, which has the
 * same id (`FirstItemButton`), and `toHaveValue` on it fails with "Not an input element".
 */
async function openWithLateItem(page: Page, path: string, product: { id: number; name: string }) {
  const itemFetched = page.waitForResponse(
    (response) => new URL(response.url()).pathname === `/api/products/${product.id}` && response.ok(),
  );
  await page.goto(path);
  await itemFetched;
  await expect(page.locator('input[id^="invoice-product-"]').first()).toHaveValue(product.name, { timeout: 15_000 });
}

function totals(page: Page) {
  return page.locator('.composer-totals');
}

async function expectBillOf(page: Page, taxable: string, total: string) {
  await expect(totals(page)).toContainText(new RegExp(`Taxable value\\s*₹${taxable.replace('.', '\\.')}`));
  await expect(totals(page)).toContainText(new RegExp(`Total\\s*₹${total.replace('.', '\\.')}`));
}

test.describe('Composer lines whose item is past the first 500 products (#1585)', () => {
  test('a saved bill opened to edit and to duplicate shows the item and the right total', async ({ authedPage: page }) => {
    const { product, ledger } = await seed(page);
    const invoice = await api<{ id: number }>(page, 'POST', '/invoices/', {
      ledger_id: ledger.id, voucher_type: 'sales', items: [{ product_id: product.id, quantity: 2, unit_price: 1000 }],
    });
    await leaveOffComposerPage(page, product.id);

    await openWithLateItem(page, `/invoices?edit=${invoice.id}`, product);
    await expect(page.getByRole('button', { name: 'Update invoice' })).toBeVisible();
    await expectBillOf(page, '2,000.00', '2,360.00');

    await openWithLateItem(page, `/invoices?duplicate=${invoice.id}`, product);
    await expectBillOf(page, '2,000.00', '2,360.00');
  });

  test('a quotation and a delivery challan converted to a bill show the right total', async ({ authedPage: page }) => {
    const { product, ledger } = await seed(page);
    const quotation = await api<{ id: number }>(page, 'POST', '/quotations/', {
      ledger_id: ledger.id, items: [{ product_id: product.id, quantity: 2, unit_price: 1000 }],
    });
    const challan = await api<{ id: number }>(page, 'POST', '/delivery-challans/', {
      ledger_id: ledger.id, items: [{ product_id: product.id, quantity: 2, unit_price: 1000 }],
    });
    await leaveOffComposerPage(page, product.id);

    await openWithLateItem(page, `/invoices?from_quotation=${quotation.id}`, product);
    await expectBillOf(page, '2,000.00', '2,360.00');

    await openWithLateItem(page, `/invoices?from_challan=${challan.id}`, product);
    await expectBillOf(page, '2,000.00', '2,360.00');
  });

  test('an item picked from the search still counts after the composer reloads its data', async ({ authedPage: page }) => {
    const { product } = await seed(page);
    await leaveOffComposerPage(page, product.id);
    const composerReload = () => page.waitForResponse((response) => {
      const url = new URL(response.url());
      return url.pathname === '/api/products/' && url.searchParams.get('page_size') === '500';
    });

    await page.goto('/invoices');
    await chooseVoucherType(page, 'sales');
    const productInputId = (await page.locator('[id^="invoice-product-"]').first().getAttribute('id')) || 'invoice-product-1';
    await selectComboboxOption(page, productInputId, product.name);
    await expectBillOf(page, '1,000.00', '1,180.00');

    // "Allow decimals for this product": the item is saved and the composer reloads.
    const quantity = page.locator('[id^="invoice-quantity-"]').first();
    await quantity.fill('1.5');
    await page.getByRole('button', { name: 'Create invoice' }).click();
    let reload = composerReload();
    await page.getByRole('button', { name: 'Allow decimals for this product' }).click();
    await reload;
    await expect(page.getByText(`Decimals allowed for ${product.name}.`)).toBeVisible();
    await expectBillOf(page, '1,500.00', '1,770.00');

    // A customer added from the composer: the reload brings a new list of customers too.
    const customerName = `AA-Late-New-${Date.now().toString(36)}`;
    await page.locator('#invoice-ledger').fill(customerName);
    await page.getByRole('option', { name: `+ Add new customer "${customerName}"` }).click();
    const sheet = page.getByRole('dialog', { name: 'Add customer', exact: true });
    reload = composerReload();
    await sheet.getByRole('button', { name: 'Save customer', exact: true }).click();
    await reload;
    await expect(page.locator('#invoice-ledger')).toHaveValue(new RegExp(customerName));

    await expect(page.locator(`#${productInputId}`)).toHaveValue(product.name);
    await expectBillOf(page, '1,500.00', '1,770.00');
  });
});
