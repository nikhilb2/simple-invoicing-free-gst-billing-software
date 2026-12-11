import { describe, expect, test } from 'vitest';
import { invoiceSaveWarningMessage } from './invoiceSaveWarnings';

describe('invoiceSaveWarningMessage', () => {
  test('shows one named purchase rate warning and the supplier next step', () => {
    expect(invoiceSaveWarningMessage([
      "Old Stock Sugar 1kg: 17.99% is not a GST rate. The supplier's rate was kept.",
    ])).toBe(
      "⚠️ Old Stock Sugar 1kg: 17.99% is not a GST rate. The supplier's rate was kept. Check it with your supplier.",
    );
  });

  test('shows the first three product warnings and the count left over', () => {
    const warnings = [
      'Item A: 17.99% is not a GST rate.',
      'Item B: 2% is not a GST rate.',
      'Item C: 99% is not a GST rate.',
      'Item D: 7.99% is not a GST rate.',
      'Item E: 6.99% is not a GST rate.',
    ];
    expect(invoiceSaveWarningMessage(warnings)).toBe(
      '⚠️ Item A: 17.99% is not a GST rate. ⚠️ Item B: 2% is not a GST rate. ⚠️ Item C: 99% is not a GST rate. and 2 more. Check it with your supplier.',
    );
  });

  test('keeps the outside-year warning together with purchase rate warnings', () => {
    expect(invoiceSaveWarningMessage(
      ['invoice_date_outside_fy', "Old Stock Sugar 1kg: 17.99% is not a GST rate. The supplier's rate was kept."],
      '⚠️ Date is outside the active financial year (2026-27).',
    )).toBe(
      "⚠️ Date is outside the active financial year (2026-27). ⚠️ Old Stock Sugar 1kg: 17.99% is not a GST rate. The supplier's rate was kept. Check it with your supplier.",
    );
  });

  test('keeps the current date warning and ignores its code when no date label is available', () => {
    expect(invoiceSaveWarningMessage(['invoice_date_outside_fy'], ''))
      .toBe('');
    expect(invoiceSaveWarningMessage(undefined)).toBe('');
  });
});
