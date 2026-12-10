import { describe, expect, test } from 'vitest';
import type { Gstr1ValidationError } from '../types/api';
import {
  getHttpStatusCode,
  groupMissingHsnExportItems,
  hasOtherBlockingGstr1Errors,
  missingHsnExportPanelState,
  missingHsnExportToast,
} from './gstr1MissingHsn';

function missing(
  productId: number | null,
  itemName: string,
  invoiceNumber: string,
): Gstr1ValidationError {
  return {
    invoice_number: invoiceNumber,
    field: `HSN (${itemName})`,
    message: 'Missing HSN',
    severity: 'error',
    product_id: productId,
    item_name: itemName,
    code: 'missing_hsn',
  };
}

describe('groupMissingHsnExportItems', () => {
  test('groups the same product across bills once and keeps bracketed names intact', () => {
    const grouped = groupMissingHsnExportItems([
      missing(7, 'Gel Pen (Box of 10)', 'INV-2026-002'),
      missing(7, 'Gel Pen (Box of 10)', 'INV-2026-001'),
      missing(7, 'Gel Pen (Box of 10)', 'INV-2026-002'),
    ]);

    expect(grouped).toEqual([{
      key: 'product:7',
      productId: 7,
      itemName: 'Gel Pen (Box of 10)',
      invoiceNumbers: ['INV-2026-001', 'INV-2026-002'],
    }]);
  });

  test('does not group distinct product ids that happen to share a name', () => {
    const grouped = groupMissingHsnExportItems([
      missing(7, 'Widget', 'INV-1'),
      missing(8, 'Widget', 'INV-2'),
    ]);

    expect(grouped.map((item) => item.key)).toEqual(['product:7', 'product:8']);
  });

  test('groups productless lines by their item name and ignores other validation errors', () => {
    const other: Gstr1ValidationError = {
      invoice_number: 'INV-1',
      field: 'GST Rate',
      message: 'Bad rate',
      severity: 'error',
      code: null,
    };
    const grouped = groupMissingHsnExportItems([
      missing(null, 'Custom description', 'INV-1'),
      missing(null, 'Custom description', 'INV-2'),
      other,
    ]);

    expect(grouped).toEqual([{
      key: 'name:custom description',
      productId: null,
      itemName: 'Custom description',
      invoiceNumbers: ['INV-1', 'INV-2'],
    }]);
  });
});

describe('missingHsnExportToast', () => {
  test('uses singular wording for one item', () => {
    expect(missingHsnExportToast(1)).toBe('GSTR-1 not exported: 1 item needs an HSN/SAC code.');
  });

  test('uses plural wording for multiple items', () => {
    expect(missingHsnExportToast(5)).toBe('GSTR-1 not exported: 5 items need an HSN/SAC code.');
  });
});

describe('missing-HSN export refusal handling', () => {
  const otherError: Gstr1ValidationError = {
    invoice_number: 'INV-1',
    field: 'Buyer GSTIN',
    message: 'Invalid buyer GSTIN',
    severity: 'error',
    code: 'invalid_buyer_gstin',
  };

  test('extracts HTTP status defensively from Axios-like errors', () => {
    expect(getHttpStatusCode({ response: { status: 400 } })).toBe(400);
    expect(getHttpStatusCode({ response: { status: '400' } })).toBeNull();
    expect(getHttpStatusCode(new Error('timeout'))).toBeNull();
  });

  test('shows the panel only for a 400 refusal with missing HSN rows', () => {
    expect(missingHsnExportPanelState(400, [missing(7, 'Widget', 'INV-1')])).toEqual({
      items: [{
        key: 'product:7',
        productId: 7,
        itemName: 'Widget',
        invoiceNumbers: ['INV-1'],
      }],
      hasOtherBlockingErrors: false,
    });
  });

  test('retains a visible flag when other blocking errors accompany missing HSN rows', () => {
    const errors = [missing(7, 'Widget', 'INV-1'), otherError];
    expect(hasOtherBlockingGstr1Errors(errors)).toBe(true);
    expect(missingHsnExportPanelState(400, errors)?.hasOtherBlockingErrors).toBe(true);
  });

  test.each([null, 0, 401, 500])('does not open the panel for HTTP status %s', (status) => {
    expect(missingHsnExportPanelState(status, [missing(7, 'Widget', 'INV-1')])).toBeNull();
  });

  test('does not open the panel when validation has no missing-HSN rows', () => {
    expect(missingHsnExportPanelState(400, [otherError])).toBeNull();
  });

  test('carries credit note numbers per bill and drops the other-problems flag for the note\'s own missing HSN', () => {
    const errors: Gstr1ValidationError[] = [
      { ...missing(7, 'Widget', 'INV-1'), credit_note_numbers: ['CN-2026-003'] },
      missing(7, 'Widget', 'INV-2'),
      {
        invoice_number: 'CN-2026-003',
        field: 'HSN (item #9)',
        message: 'Missing HSN, which Table 12 needs.',
        severity: 'error',
        code: 'credit_note_missing_hsn',
      },
    ];
    const panel = missingHsnExportPanelState(400, errors);

    expect(panel?.items[0].creditNotes).toEqual({ 'INV-1': ['CN-2026-003'] });
    expect(panel?.hasOtherBlockingErrors).toBe(false);
    expect(hasOtherBlockingGstr1Errors([...errors, otherError])).toBe(true);
  });
});
