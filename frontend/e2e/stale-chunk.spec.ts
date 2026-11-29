import { test, expect, clickNavLink } from './fixtures';

/**
 * A page's file is gone after a deploy (#1181). The route below stands in for
 * the removed file: the dev server serves /src/pages/AnalyticsPage.tsx, a build
 * serves assets/AnalyticsPage-<hash>.js.
 */
const ANALYTICS_FILE = /AnalyticsPage[.-]/;

test.describe('Page file missing after a deploy', () => {
  test('shows a card in the page area and keeps the header and menu', async ({ authedPage: page }) => {
    await page.route(ANALYTICS_FILE, (route) => route.fulfill({ status: 404, body: 'gone' }));
    await clickNavLink(page, '/analytics');

    const card = page.locator('main.page-frame .page-error-card');
    await expect(card.getByRole('heading', { name: "This page didn't load" })).toBeVisible();
    await expect(card).toContainText('Simple Invoicing was updated while this tab was open.');
    await expect(card.getByRole('button', { name: 'Reload page' })).toBeVisible();
    await expect(card.getByRole('button', { name: 'Go to dashboard' })).toBeVisible();
    await expect(page.locator('header')).toBeVisible();

    // The menu still works, and leaving the page clears the card.
    await clickNavLink(page, '/invoices');
    await expect(page).toHaveURL(/\/invoices/);
    await expect(page.locator('.page-error-card')).toHaveCount(0);
  });

  test('"Go to dashboard" leaves the card and opens the dashboard', async ({ authedPage: page }) => {
    await page.route(ANALYTICS_FILE, (route) => route.fulfill({ status: 404, body: 'gone' }));
    await clickNavLink(page, '/analytics');
    await page.getByRole('button', { name: 'Go to dashboard' }).click();
    await expect(page).toHaveURL('/');
    await expect(page.locator('.page-error-card')).toHaveCount(0);
  });

  test('shows the offline text when the browser is offline', async ({ authedPage: page, context }) => {
    await page.route(ANALYTICS_FILE, (route) => route.abort('internetdisconnected'));
    await context.setOffline(true);
    await clickNavLink(page, '/analytics');
    await expect(page.locator('.page-error-card')).toContainText(
      'You seem to be offline. Check your internet, then reload.',
    );
    await context.setOffline(false);
  });

  test('reloads once for vite:preloadError, then leaves the second one to the card', async ({ authedPage: page }) => {
    const fire = () =>
      page.evaluate(() => {
        const event = new Event('vite:preloadError', { cancelable: true });
        window.dispatchEvent(event);
        return event.defaultPrevented;
      });

    const reloaded = page.waitForEvent('load');
    expect(await fire()).toBe(true);
    await reloaded;
    // Within 10 seconds of the reload: not prevented, so Vite rethrows to the boundary.
    expect(await fire()).toBe(false);
  });
});
