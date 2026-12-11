import { test, expect, financialYearLabels } from './fixtures';

test.describe('Financial Year Switcher', () => {
  test('FY switcher section is visible in the nav panel', async ({ authedPage: page }) => {
    await expect(page.getByText('Financial Year')).toBeVisible({ timeout: Number((globalThis as any).process?.env?.E2E_EXPECT_TIMEOUT_MS || '5000') });
  });

  test('FY switcher dropdown button shows active FY label or fallback', async ({ authedPage: page }) => {
    const fyButton = page.getByTestId('fy-switcher');
    await expect(fyButton).toBeVisible({ timeout: Number((globalThis as any).process?.env?.E2E_EXPECT_TIMEOUT_MS || '5000') });
    // Button must have some text (either a FY label or "No active FY")
    const text = await fyButton.textContent();
    expect(text?.trim().length).toBeGreaterThan(0);
  });

  test('FY dropdown opens and shows FY list or empty state', async ({ authedPage: page }) => {
    const fyButton = page.getByTestId('fy-switcher');
    await fyButton.click();

    // The dropdown listbox should be visible
    const listbox = page.locator('[role="listbox"]');
    await expect(listbox).toBeVisible({ timeout: 5_000 });
  });

  test('FY dropdown shows "+ New FY" button', async ({ authedPage: page }) => {
    const fyButton = page.getByTestId('fy-switcher');
    await fyButton.click();

    const listbox = page.locator('[role="listbox"]');
    await expect(listbox).toBeVisible({ timeout: 5_000 });
    await expect(listbox.locator('button:has-text("+ New FY")')).toBeVisible({ timeout: 5_000 });
  });

  test('clicking outside FY dropdown closes it', async ({ authedPage: page }) => {
    const fyButton = page.getByTestId('fy-switcher');
    await fyButton.click();

    const listbox = page.locator('[role="listbox"]');
    await expect(listbox).toBeVisible({ timeout: 5_000 });

    // Click somewhere else on the page
    await page.locator('h1').first().click();
    await expect(listbox).not.toBeVisible({ timeout: 3_000 });
  });

  test('New FY modal opens with all required fields', async ({ authedPage: page }) => {
    const fyButton = page.getByTestId('fy-switcher');
    await fyButton.click();

    const listbox = page.locator('[role="listbox"]');
    await expect(listbox).toBeVisible({ timeout: 5_000 });
    await listbox.locator('button:has-text("+ New FY")').click();

    const dialog = page.locator('[role="dialog"][aria-label="Create new financial year"]');
    await expect(dialog).toBeVisible({ timeout: 5_000 });

    // Starting year number input
    await expect(dialog.locator('input[type="number"]')).toBeVisible();
    // No date inputs
    await expect(dialog.locator('input[type="date"]')).toHaveCount(0);
    // Cancel button
    await expect(dialog.locator('button:has-text("Cancel")')).toBeVisible();
    // Create button
    await expect(dialog.locator('button:has-text("Create")')).toBeVisible();
  });

  test('New FY modal can be cancelled', async ({ authedPage: page }) => {
    const fyButton = page.getByTestId('fy-switcher');
    await fyButton.click();
    const listbox = page.locator('[role="listbox"]');
    await expect(listbox).toBeVisible({ timeout: 5_000 });
    await listbox.locator('button:has-text("+ New FY")').click();

    const dialog = page.locator('[role="dialog"][aria-label="Create new financial year"]');
    await expect(dialog).toBeVisible({ timeout: 5_000 });

    await dialog.locator('button:has-text("Cancel")').click();
    await expect(dialog).not.toBeVisible({ timeout: 3_000 });
  });

  test('New FY modal validates required fields', async ({ authedPage: page }) => {
    const fyButton = page.getByTestId('fy-switcher');
    await fyButton.click();
    const listbox = page.locator('[role="listbox"]');
    await expect(listbox).toBeVisible({ timeout: 5_000 });
    await listbox.locator('button:has-text("+ New FY")').click();

    const dialog = page.locator('[role="dialog"][aria-label="Create new financial year"]');
    await expect(dialog).toBeVisible({ timeout: 5_000 });

    // Submit with empty year field
    await dialog.locator('button:has-text("Create")').click();
    await expect(dialog.locator('text=Enter a 4-digit starting year, like 2027.')).toBeVisible({ timeout: 3_000 });
  });

  test('can create a new financial year', async ({ authedPage: page }) => {
    // Only a year right next to the existing ones can be added (#1689),
    // so take the year after the latest existing one.
    const labels = await financialYearLabels(page);
    const startYears = labels.map((label) => parseInt(label.split('-')[0], 10)).filter((y) => !Number.isNaN(y));
    const now = new Date();
    const currentStartYear = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
    const testYear = startYears.length > 0 ? Math.max(...startYears) + 1 : currentStartYear + 1;
    const testLabel = `${testYear}-${String(testYear + 1).slice(-2)}`;

    const fyButton = page.getByTestId('fy-switcher');
    await fyButton.click();
    const listbox = page.locator('[role="listbox"]');
    await expect(listbox).toBeVisible({ timeout: 5_000 });

    await listbox.locator('button:has-text("+ New FY")').click();

    const dialog = page.locator('[role="dialog"][aria-label="Create new financial year"]');
    await expect(dialog).toBeVisible({ timeout: 5_000 });

    await dialog.locator('input[type="number"]').fill(String(testYear));

    await dialog.locator('button:has-text("Create")').click();

    // Create asks once before adding, naming the year (#1689).
    await expect(dialog.locator(`text=Add FY ${testLabel}`)).toBeVisible({ timeout: 3_000 });
    await expect(dialog.locator("text=Once added, a financial year can't be renamed or deleted.")).toBeVisible();
    await dialog.locator(`button:has-text("Add FY ${testLabel}")`).click();

    // Modal should close
    await expect(dialog).not.toBeVisible({ timeout: Number((globalThis as any).process?.env?.E2E_EXPECT_TIMEOUT_MS || '5000') });

    // New FY should appear in the dropdown
    await fyButton.click();
    await expect(page.locator(`[role="listbox"] button:has-text("${testLabel}")`)).toBeVisible({ timeout: 5_000 });
  });

  test('refuses a year that does not fit next to the existing years', async ({ authedPage: page }) => {
    const fyButton = page.getByTestId('fy-switcher');
    await fyButton.click();
    const listbox = page.locator('[role="listbox"]');
    await expect(listbox).toBeVisible({ timeout: 5_000 });
    await listbox.locator('button:has-text("+ New FY")').click();

    const dialog = page.locator('[role="dialog"][aria-label="Create new financial year"]');
    await expect(dialog).toBeVisible({ timeout: 5_000 });

    await dialog.locator('input[type="number"]').fill('2072');
    await expect(dialog.locator('text=can be added. A new year goes right after your last year')).toBeVisible({ timeout: 3_000 });
    await dialog.locator('button:has-text("Create")').click();

    // Still open, and 2072-73 was not added.
    await expect(dialog).toBeVisible({ timeout: 3_000 });
    expect(await financialYearLabels(page)).not.toContain('2072-73');
  });

  test('cannot create a duplicate financial year', async ({ authedPage: page }) => {
    const fyButton = page.getByTestId('fy-switcher');
    await fyButton.click();
    const listbox = page.locator('[role="listbox"]');
    await expect(listbox).toBeVisible({ timeout: 5_000 });

    // Use the first listed FY option’s label to attempt a duplicate
    const firstOption = listbox.locator('[role="option"]').first();
    await expect(firstOption).toBeVisible({ timeout: 5_000 });
    const existingLabel = (await firstOption.textContent())?.replace('\u2713', '').trim() ?? '';
    // Extract the starting year from e.g. "2025-26"
    const existingYear = parseInt(existingLabel.split('-')[0], 10);

    await listbox.locator('button:has-text("+ New FY")').click();

    const dialog = page.locator('[role="dialog"][aria-label="Create new financial year"]');
    await expect(dialog).toBeVisible({ timeout: 5_000 });

    await dialog.locator('input[type="number"]').fill(String(existingYear));
    await dialog.locator('button:has-text("Create")').click();

    // Modal should remain open with an error
    await expect(dialog).toBeVisible({ timeout: 3_000 });
    await expect(dialog.locator(`text=Financial year ${existingLabel} already exists.`)).toBeVisible({ timeout: 3_000 });
  });

  test('can switch the active financial year', async ({ authedPage: page }) => {
    // First ensure at least two FYs exist — create a second if needed
    const fyButton = page.getByTestId('fy-switcher');
    await fyButton.click();

    const listbox = page.locator('[role="listbox"]');
    await expect(listbox).toBeVisible({ timeout: 5_000 });

    const fyOptions = listbox.locator('[role="option"]');
    const count = await fyOptions.count();

    if (count < 2) {
      // Create a second FY
      await listbox.locator('button:has-text("+ New FY")').click();
      const dialog = page.locator('[role="dialog"][aria-label="Create new financial year"]');
      await expect(dialog).toBeVisible({ timeout: 5_000 });
      const labels = await financialYearLabels(page);
      const startYears = labels.map((label) => parseInt(label.split('-')[0], 10)).filter((y) => !Number.isNaN(y));
      const nextYear = Math.max(...startYears) + 1;
      const nextLabel = `${nextYear}-${String(nextYear + 1).slice(-2)}`;
      await dialog.locator('input[type="number"]').fill(String(nextYear));
      await dialog.locator('button:has-text("Create")').click();
      await dialog.locator(`button:has-text("Add FY ${nextLabel}")`).click();
      await expect(dialog).not.toBeVisible({ timeout: Number((globalThis as any).process?.env?.E2E_EXPECT_TIMEOUT_MS || '5000') });

      // Re-open dropdown
      await fyButton.click();
      await expect(listbox).toBeVisible({ timeout: 5_000 });
    }

    // Click the first non-active FY
    const allOptions = listbox.locator('[role="option"]');
    const optCount = await allOptions.count();
    let switched = false;
    for (let i = 0; i < optCount; i++) {
      const opt = allOptions.nth(i);
      const selected = await opt.getAttribute('aria-selected');
      if (selected !== 'true') {
        const label = await opt.textContent();
        await opt.click();
        // Dropdown should close and button label should update
        await expect(listbox).not.toBeVisible({ timeout: 3_000 });
        const newLabel = await fyButton.textContent();
        expect(newLabel?.trim()).toContain(label?.trim().replace('✓', '').trim());
        switched = true;
        break;
      }
    }

    if (!switched) {
      // Only one FY exists and it's active — that's fine
      await page.locator('h1').first().click();
    }
  });
});
