import { test, expect, clickNavLink, openSidebarSection } from './fixtures';

const MOBILE = { width: 390, height: 844 };
const DESKTOP = { width: 1280, height: 800 };

test.describe('Mobile nav drawer', () => {
  test.beforeEach(async ({ authedPage: page }) => {
    await page.setViewportSize(MOBILE);
    await page.goto('/');
  });

  test('hides sidebar and shows sidebar-toggle on mobile', async ({
    authedPage: page,
  }) => {
    await expect(page.locator('.sidebar-toggle')).toBeVisible();
  });

  test('opens sidebar when toggle is tapped', async ({ authedPage: page }) => {
    await expect(page.locator('.sidebar')).not.toHaveClass(/sidebar--open/);
    await page.click('.sidebar-toggle');
    await expect(page.locator('.sidebar')).toHaveClass(/sidebar--open/);
  });

  // The drawer shows the same two-level rail as the desktop sidebar, so what
  // is visible on open is the *top level*: two plain links, four section
  // toggles and the settings footer link. Leaf pages like Products & Stock
  // live inside a section and only appear once it is expanded (asserted
  // below); Company isn't in the rail at all any more — it moved behind
  // Settings.
  test('drawer contains every top-level nav row', async ({ authedPage: page }) => {
    await page.click('.sidebar-toggle');
    const sidebar = page.locator('.sidebar');
    await expect(sidebar).toBeVisible();
    for (const label of [
      'Overview',
      'Sales',
      'Catalogue',
      'Reports',
      'Marketplace',
      'Ledgers',
      'Settings',
    ]) {
      await expect(sidebar.getByText(label, { exact: true })).toBeVisible();
    }
  });

  test('expanding a section reveals its pages in the drawer', async ({
    authedPage: page,
  }) => {
    await page.click('.sidebar-toggle');
    await expect(page.locator('.sidebar').getByText('Products & Stock')).toHaveCount(0);

    // The Catalogue header opens /catalogue and closes the drawer (#1280);
    // openSidebarSection reopens it, now with the section expanded.
    await openSidebarSection(page, 'catalogue');
    await expect(page).toHaveURL('/catalogue');
    const sidebar = page.locator('.sidebar');
    // Two children, not four: Products, Inventory and Products & Inventory
    // were three views of one record and are now one entry.
    for (const label of ['Products & Stock', 'Produce Items']) {
      await expect(sidebar.getByText(label, { exact: true })).toBeVisible();
    }
    await expect(sidebar.locator('#nav-section-catalogue a.sidebar__link--child')).toHaveCount(2);
  });

  test('navigates and closes sidebar when a nav link is tapped', async ({
    authedPage: page,
  }) => {
    await page.click('.sidebar-toggle');
    await expect(page.locator('.sidebar')).toHaveClass(/sidebar--open/);
    // Products & Stock sits under the catalogue section, so the tap has to
    // disclose it first. Since #1280 the Catalogue header itself opens
    // /catalogue and closes the drawer; clickNavLink reopens the drawer and
    // taps the leaf, which closes it again.
    await clickNavLink(page, '/catalogue');
    await expect(page.locator('.sidebar')).not.toHaveClass(/sidebar--open/);
    await expect(page.locator('h1')).toContainText('Products & Stock', {
      timeout: 5_000,
    });
  });

  test('closes sidebar when backdrop is tapped', async ({ authedPage: page }) => {
    await page.click('.sidebar-toggle');
    await expect(page.locator('.sidebar-backdrop')).toBeVisible();
    await page.locator('.sidebar-backdrop').click({ position: { x: 320, y: 400 } });
    await expect(page.locator('.sidebar')).not.toHaveClass(/sidebar--open/);
  });

  test('closes sidebar when close button is tapped', async ({
    authedPage: page,
  }) => {
    await page.click('.sidebar-toggle');
    await expect(page.locator('.sidebar')).toHaveClass(/sidebar--open/);
    await page.locator('.sidebar__close').click();
    await expect(page.locator('.sidebar')).not.toHaveClass(/sidebar--open/);
  });

  test('closes sidebar when Escape key is pressed', async ({
    authedPage: page,
  }) => {
    await page.click('.sidebar-toggle');
    await expect(page.locator('.sidebar')).toHaveClass(/sidebar--open/);
    await page.keyboard.press('Escape');
    await expect(page.locator('.sidebar')).not.toHaveClass(/sidebar--open/);
  });

  test('sidebar has correct accessibility attributes', async ({
    authedPage: page,
  }) => {
    await expect(page.locator('.sidebar-toggle')).toHaveAttribute(
      'aria-label',
      'Open navigation',
    );
    await page.click('.sidebar-toggle');
    const sidebar = page.locator('.sidebar');
    await expect(sidebar).toHaveAttribute('role', 'dialog');
    await expect(sidebar).toHaveAttribute('aria-modal', 'true');
    await expect(sidebar).toHaveAttribute('aria-label', 'Navigation drawer');
  });

  // The closed drawer is translated off screen but stays in the document. Without
  // `inert` its links are still tab stops and still read by a screen reader, which
  // is 19 hidden stops before the first visible control (issue #1515).
  test('closed drawer is inert, so the first tab stop is Open navigation', async ({
    authedPage: page,
  }) => {
    await expect(page.locator('.sidebar')).toHaveAttribute('inert', '');
    // The acceptance criterion is about the first stop, not merely that one
    // hidden link was skipped: Tab from the top must land on the toggle.
    await page.keyboard.press('Tab');
    await expect(page.locator('.sidebar-toggle')).toBeFocused();
  });

  test('opening the drawer removes inert and focuses the first link', async ({
    authedPage: page,
  }) => {
    await page.click('.sidebar-toggle');
    await expect(page.locator('.sidebar')).not.toHaveAttribute('inert', '');
    const firstLink = page.locator('.sidebar__nav a').first();
    await expect(firstLink).toHaveText(/Overview/);
    await expect(firstLink).toBeFocused();
  });

  test('Tab from Overview moves down the menu', async ({ authedPage: page }) => {
    await page.click('.sidebar-toggle');
    const nav = page.locator('.sidebar__nav');
    // Wait for the drawer to put focus on Overview before pressing Tab, or the
    // key can land before the focus move and start from the toggle instead.
    await expect(nav.getByRole('link', { name: 'Overview' })).toBeFocused();
    await page.keyboard.press('Tab');
    // The row under Overview is the Sales section header, a <button>, not a
    // link: counting only `a` elements skipped it and pointed at Invoice
    // composer, one row further down.
    await expect(nav.getByRole('button', { name: 'Sales', exact: true })).toBeFocused();
  });

  test('Escape closes the drawer and returns focus to the toggle', async ({
    authedPage: page,
  }) => {
    await page.click('.sidebar-toggle');
    await expect(page.locator('.sidebar__nav a').first()).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.locator('.sidebar')).not.toHaveClass(/sidebar--open/);
    await expect(page.locator('.sidebar-toggle')).toBeFocused();
  });

  test('Close navigation returns focus to the toggle', async ({ authedPage: page }) => {
    await page.click('.sidebar-toggle');
    await page.click('.sidebar__close');
    await expect(page.locator('.sidebar')).not.toHaveClass(/sidebar--open/);
    await expect(page.locator('.sidebar-toggle')).toBeFocused();
  });

  test('tapping a page closes the drawer and returns focus to the toggle', async ({
    authedPage: page,
  }) => {
    await page.click('.sidebar-toggle');
    await page.locator('.sidebar__nav a', { hasText: 'Ledgers' }).first().click();
    await expect(page.locator('.sidebar')).not.toHaveClass(/sidebar--open/);
    await expect(page.locator('.sidebar-toggle')).toBeFocused();
  });

  test('desktop rail is never inert and its first tab stop is the logo', async ({
    authedPage: page,
  }) => {
    await page.setViewportSize(DESKTOP);
    await page.goto('/');
    await expect(page.locator('.sidebar')).not.toHaveAttribute('inert', '');
    await page.keyboard.press('Tab');
    await expect(page.locator('a.sidebar__brand')).toBeFocused();
  });

  test('hides sidebar-toggle on desktop viewport', async ({
    authedPage: page,
  }) => {
    await page.setViewportSize(DESKTOP);
    await expect(page.locator('.sidebar-toggle')).toBeHidden();
    await expect(page.locator('.sidebar')).toBeVisible();
  });
});
