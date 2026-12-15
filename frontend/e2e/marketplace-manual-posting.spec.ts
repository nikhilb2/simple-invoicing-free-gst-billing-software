import { expect, test, type Page } from '@playwright/test';
import type { MarketplaceOrder, OrderSide } from '../src/features/marketplace/types';

type OrderFixture = Pick<MarketplaceOrder,
  'id' | 'side' | 'remote_order_id' | 'state' | 'posting_state' | 'posted_invoice_id'
  | 'posted_invoice_number' | 'posting_error' | 'items' | 'counterparty_name' | 'currency_code'>;

function order(id: number, side: OrderSide, change: Partial<OrderFixture> = {}): OrderFixture {
  return {
    id,
    side,
    remote_order_id: `order-${id}`,
    state: side === 'sell' ? 'accepted' : 'posted',
    posting_state: 'pending',
    posted_invoice_id: null,
    posted_invoice_number: null,
    posting_error: null,
    items: [],
    counterparty_name: 'Example trader',
    currency_code: 'INR',
    ...change,
  };
}

async function openOrders(
  page: Page,
  orders: OrderFixture[],
  {
    autoPost = false,
    postingError = '',
    requestFails = false,
    mobile = false,
    beforePosting = () => Promise.resolve(),
  } = {},
) {
  if (mobile) await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem('token', 'marketplace-posting-fixture'));
  const company = { id: 1, name: 'Marketplace fixture', currency_code: 'INR', is_active: true };
  await page.route((url) => url.pathname.startsWith('/api/'), async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace(/\/$/, '');
    const action = path.match(/^\/api\/marketplace\/orders\/(\d+)\/(accept|retry-posting)$/);
    if (action) {
      const current = orders.find((item) => item.id === Number(action[1]))!;
      if (action[2] === 'retry-posting') await beforePosting();
      if (action[2] === 'accept') {
        Object.assign(current, { state: 'accepted', posting_state: 'pending' });
      } else if (requestFails) {
        await route.fulfill({ status: 503, json: { detail: 'Fixture unavailable' } });
        return;
      } else if (postingError) {
        current.posting_error = postingError;
      } else {
        Object.assign(current, {
          posting_state: 'posted',
          posted_invoice_id: current.id + 100,
          posted_invoice_number: current.side === 'sell' ? 'INV-2026-001' : 'PINV-2026-001',
        });
      }
      await route.fulfill({ json: current });
      return;
    }

    const responses: Record<string, unknown> = {
      '/api/auth/me': { id: 1, email: 'posting@example.test', role: 'admin', active_company_id: 1 },
      '/api/company': company,
      '/api/company/companies': [company],
      '/api/company/companies/capability': { can_create_company: false },
      '/api/financial-years': [],
      '/api/marketplace/connection': { status: 'connected', auto_post: autoPost, last_sync_at: null },
      '/api/marketplace/sync': { applied: 0, failed: 0, cursor: 0 },
      '/api/marketplace/orders': {
        items: orders.filter((item) => item.side === url.searchParams.get('side')),
        total_pages: 1,
      },
    };
    if (path in responses) await route.fulfill({ json: responses[path] });
    else await route.fulfill({ status: 404, json: { detail: 'No fixture for this endpoint' } });
  });
  await page.goto('/marketplace/orders');
  await expect(page.getByRole('heading', { name: 'Orders', exact: true })).toBeVisible();
}

test('only locally unposted eligible orders can be posted by hand', async ({ page }, testInfo) => {
  await openOrders(page, [
    order(1, 'sell'),
    order(2, 'sell', { state: 'pending', posting_state: 'not_required' }),
    order(3, 'sell', { state: 'rejected' }),
    order(4, 'sell', { state: 'cancelled' }),
    order(5, 'sell', { state: 'expired' }),
    order(6, 'sell', { posting_state: 'posted', posted_invoice_id: 106 }),
    order(7, 'sell', { posting_state: 'failed' }),
    order(8, 'buy'),
    order(9, 'buy', { state: 'accepted', posting_state: 'not_required' }),
  ], { mobile: true });

  await expect(page.getByRole('button', { name: 'order-1', exact: true })).toBeVisible();
  await page.locator('.marketplace-table-scroll').evaluate((table) => {
    table.scrollLeft = table.scrollWidth;
  });
  const screenshot = testInfo.outputPath('mobile-selling.png');
  await page.screenshot({ path: screenshot });
  await testInfo.attach('Selling on mobile', { path: screenshot, contentType: 'image/png' });

  const postInvoice = page.getByRole('button', { name: 'Post invoice', exact: true });
  await expect(postInvoice).toHaveCount(1);
  expect((await postInvoice.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await postInvoice.focus();
  await expect(postInvoice).toBeFocused();
  await expect(page.getByText('Not posted yet: no invoice, stock unchanged')).toBeVisible();
  const retry = page.getByRole('button', { name: 'Retry posting' });
  await expect(retry).toHaveCount(1);
  expect((await retry.boundingBox())!.height).toBeGreaterThanOrEqual(44);

  await page.getByRole('tab', { name: 'Buying' }).click();
  await expect(page.getByRole('button', { name: 'Post purchase bill', exact: true })).toHaveCount(1);
  await expect(page.getByText('Not posted yet: no purchase bill, stock unchanged')).toBeVisible();
  await page.getByRole('button', { name: 'Post purchase bill', exact: true }).click();
  await expect(page.getByText('Purchase bill PINV-2026-001 posted.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Invoice PINV-2026-001' })).toBeVisible();
});

for (const autoPost of [false, true]) {
  test(`accept describes ${autoPost ? 'automatic' : 'manual'} posting`, async ({ page }) => {
    await openOrders(page, [
      order(1, 'sell', { state: 'pending', posting_state: 'not_required' }),
      order(2, 'sell', { posting_state: 'failed' }),
    ], { autoPost });
    await page.getByRole('button', { name: 'Accept', exact: true }).click();
    await expect(page.getByText(autoPost
      ? 'Order accepted. A sales invoice will be posted and your stock decremented.'
      : 'Order accepted. Press Post invoice on this order to create the sales invoice and take the stock out.',
    )).toBeVisible();
    await expect(page.getByRole('button', { name: 'Retry posting' })).toBeVisible();
    const post = page.getByRole('button', { name: 'Post invoice', exact: true });
    if (autoPost) {
      await expect(post).toHaveCount(0);
    } else {
      await post.click();
      await expect(page.getByText('Invoice INV-2026-001 posted.')).toBeVisible();
      await expect(page.getByRole('link', { name: 'Invoice INV-2026-001' })).toBeVisible();
    }
  });
}

test('a posting error returned by the endpoint switches the row to retry', async ({ page }) => {
  await openOrders(page, [order(1, 'sell')], { postingError: 'No financial year' });
  await page.getByRole('button', { name: 'Post invoice', exact: true }).click();
  await expect(page.getByText('Unable to post the invoice: No financial year')).toBeVisible();
  await expect(page.getByText('Posting failed', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Retry posting' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Post invoice', exact: true })).toHaveCount(0);
});

test('a failed request leaves the order available for another attempt', async ({ page }) => {
  // The web font can load between the two width checks below and change the button's width,
  // so this test stays on the fallback font.
  await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) => route.abort());
  const posting = Promise.withResolvers<void>();
  await openOrders(page, [order(1, 'sell')], {
    requestFails: true,
    beforePosting: () => posting.promise,
  });
  const post = page.getByRole('button', { name: 'Post invoice', exact: true });
  await expect(post).toBeVisible();
  const width = (await post.boundingBox())!.width;
  await post.click();
  const pending = page.getByRole('button', { name: 'Posting…', exact: true });
  await expect(pending).toBeDisabled();
  expect((await pending.boundingBox())!.width).toBe(width);
  posting.resolve();
  await expect(page.getByText('Unable to post this invoice')).toBeVisible();
  await expect(post).toBeEnabled();
});
