import { describe, expect, it } from 'vitest';
import type { Serial } from '../features/serials/types';
import type { Product } from '../types/api';
import {
  creditSerialRows,
  isSerialReturnLine,
  keepTickable,
  refusedSerial,
  refusedSerialMessage,
  returnLineQuantity,
  returnPayloadItems,
  returnedOnNoteNumber,
  sentBackNoteNumber,
  serialsCopy,
  tickedCounter,
} from './creditNoteSerials';

const BILL = 12;

function unit(serial_number: string, status: Serial['status'], salesInvoice: { id: number; number: string } | null, note: string | null = null): Serial {
  return {
    id: serial_number.length,
    serial_number,
    status,
    product_id: 3,
    product: { id: 3, name: 'Galaxy M14 phone' } as Product,
    purchase_invoice: { id: 1, invoice_number: 'PUR-1', invoice_date: '2026-12-01' },
    sales_invoice: salesInvoice ? { id: salesInvoice.id, invoice_number: salesInvoice.number, invoice_date: '2026-12-02' } : null,
    note,
    created_at: '2026-12-01T00:00:00Z',
  };
}

describe('creditSerialRows (issue 1603)', () => {
  const units = [
    unit('DEMO-IMEI-0003', 'in_stock', { id: BILL, number: 'INV-2026-002' }, 'Returned on credit note CN-2026-002'),
    unit('DEMO-IMEI-0004', 'sold', { id: BILL, number: 'INV-2026-002' }),
    unit('DEMO-IMEI-0005', 'sold', { id: 19, number: 'INV-2026-009' }),
    unit('DEMO-IMEI-0006', 'sold', { id: 19, number: 'INV-2026-009' }),
  ];

  it('lets only a unit still sold on this bill be ticked, in the bill order', () => {
    const rows = creditSerialRows(['DEMO-IMEI-0003', 'DEMO-IMEI-0004', 'DEMO-IMEI-0005'], units, BILL);
    expect(rows).toEqual([
      { serialNumber: 'DEMO-IMEI-0003', tickable: false, detail: 'Returned on CN-2026-002' },
      { serialNumber: 'DEMO-IMEI-0004', tickable: true, detail: null },
      { serialNumber: 'DEMO-IMEI-0005', tickable: false, detail: 'Now sold on INV-2026-009' },
    ]);
  });

  it('never offers a unit of another bill that is not on this one', () => {
    const rows = creditSerialRows(['DEMO-IMEI-0004'], units, BILL);
    expect(rows.map((row) => row.serialNumber)).toEqual(['DEMO-IMEI-0004']);
  });

  it('says "Already returned" when the return left no note number', () => {
    const rows = creditSerialRows(['X1'], [unit('X1', 'in_stock', { id: BILL, number: 'INV-2026-002' })], BILL);
    expect(rows).toEqual([{ serialNumber: 'X1', tickable: false, detail: 'Already returned' }]);
  });

  it('explains when a unit is no longer listed (written off) and matches codes case-insensitively', () => {
    const rows = creditSerialRows(['gone-1', 'demo-imei-0004'], units, BILL);
    expect(rows).toEqual([
      { serialNumber: 'gone-1', tickable: false, detail: 'No longer in stock' },
      { serialNumber: 'demo-imei-0004', tickable: true, detail: null },
    ]);
  });

  it('reads the note number a return stamped', () => {
    expect(returnedOnNoteNumber('Returned on credit note CN-2026-002')).toBe('CN-2026-002');
    expect(returnedOnNoteNumber('Damaged in store')).toBeNull();
    expect(returnedOnNoteNumber(null)).toBeNull();
  });

  it('counts only the tickable serials and drops ticks that became disabled', () => {
    const rows = creditSerialRows(['DEMO-IMEI-0003', 'DEMO-IMEI-0004', 'DEMO-IMEI-0005'], units, BILL);
    expect(tickedCounter(['DEMO-IMEI-0004'], rows)).toBe('1 of 1 ticked');
    expect(tickedCounter([], rows)).toBe('0 of 1 ticked');
    expect(keepTickable(['DEMO-IMEI-0003', 'DEMO-IMEI-0004'], rows)).toEqual(['DEMO-IMEI-0004']);
  });
});

describe('returnPayloadItems (issue 1603)', () => {
  const lines = [
    { invoiceId: BILL, invoiceItemId: 40, quantityKey: '12:40', serialLine: true },
    { invoiceId: BILL, invoiceItemId: 41, quantityKey: '12:41', serialLine: false },
    { invoiceId: BILL, invoiceItemId: 42, quantityKey: '12:42', serialLine: true },
  ];

  it('sends the ticked serials with the quantity equal to their count', () => {
    const items = returnPayloadItems(lines, { '12:41': '2', '12:40': '9' }, { '12:40': ['A1', 'A2'], '12:42': [] });
    expect(items).toEqual([
      { invoice_id: BILL, invoice_item_id: 40, quantity: 2, serial_numbers: ['A1', 'A2'] },
      { invoice_id: BILL, invoice_item_id: 41, quantity: 2 },
    ]);
  });

  it('leaves out a serial line with nothing ticked, even if a quantity was typed before', () => {
    expect(returnPayloadItems([lines[0]], { '12:40': '1' }, {})).toEqual([]);
  });

  it('keeps a line without serial tracking exactly as before: typed quantity, no serial_numbers key', () => {
    const [item] = returnPayloadItems([lines[1]], { '12:41': '1.5' }, { '12:41': ['ignored'] });
    expect(item).toEqual({ invoice_id: BILL, invoice_item_id: 41, quantity: 1.5 });
    expect('serial_numbers' in item).toBe(false);
  });

  it('shows the ticked count as the line quantity, blank (placeholder 0) when none', () => {
    expect(returnLineQuantity(lines[0], {}, { '12:40': ['A1'] })).toBe('1');
    expect(returnLineQuantity(lines[0], { '12:40': '3' }, {})).toBe('');
    expect(returnLineQuantity(lines[1], { '12:41': '3' }, {})).toBe('3');
  });
});

describe('isSerialReturnLine (issue 1603)', () => {
  const item = { serial_numbers: ['A1'], serials_applied: true };

  it('is a return of a tracked line only, never a discount note', () => {
    expect(isSerialReturnLine({ creditNoteType: 'return', direction: 'outward', trackSerials: true, item })).toBe(true);
    expect(isSerialReturnLine({ creditNoteType: 'discount', direction: 'outward', trackSerials: true, item })).toBe(false);
    // A supplier return moves serials too (#1608).
    expect(isSerialReturnLine({ creditNoteType: 'return', direction: 'inward', trackSerials: true, item })).toBe(true);
    expect(isSerialReturnLine({ creditNoteType: 'discount', direction: 'inward', trackSerials: true, item })).toBe(false);
  });

  it('keeps the quantity box for a line billed before tracking was on', () => {
    expect(isSerialReturnLine({ creditNoteType: 'return', direction: 'outward', trackSerials: true, item: { serial_numbers: [], serials_applied: false } })).toBe(false);
  });

  it('uses the editable quantity when tracking has since been switched off, even if the bill retains serials', () => {
    expect(isSerialReturnLine({ creditNoteType: 'return', direction: 'outward', trackSerials: false, item })).toBe(false);
  });

  it('shows the picker from the bill when the product is not loaded and the bill has serials', () => {
    expect(isSerialReturnLine({ creditNoteType: 'return', direction: 'outward', trackSerials: null, item })).toBe(true);
  });

  it('keeps the editable quantity when the product is not loaded and the bill has no serials', () => {
    expect(isSerialReturnLine({ creditNoteType: 'return', direction: 'outward', trackSerials: null, item: { serial_numbers: [] } })).toBe(false);
  });

  it('keeps the editable quantity for an untracked product with no serials', () => {
    expect(isSerialReturnLine({ creditNoteType: 'return', direction: 'outward', trackSerials: false, item: { serial_numbers: [] } })).toBe(false);
  });
});

describe('refusedSerial (issue 1603)', () => {
  it('finds the serial a server refusal names, when it is on this line', () => {
    expect(refusedSerial('Serial DEMO-IMEI-0004 did not go out on INV-2026-002', ['demo-imei-0004'])).toBe('demo-imei-0004');
    expect(refusedSerial('Serial DEMO-IMEI-0004 did not go out on INV-2026-002', ['OTHER'])).toBeNull();
    expect(refusedSerial('Galaxy M14 phone is serial-tracked — provide 1 serial number', ['DEMO-IMEI-0004'])).toBeNull();
  });

  it('words the inline message as the spec does', () => {
    expect(refusedSerialMessage('DEMO-IMEI-0004')).toBe(
      "DEMO-IMEI-0004 can't be returned: it was already returned on another note. The list is updated; tick the ones coming back.",
    );
  });
});

describe('supplier return serials (issue 1608)', () => {
  const PURCHASE = 1;
  const item = { serial_numbers: ['P1', 'P2', 'P3', 'P4'], serials_applied: true };
  // A purchase bill of four phones: P1 in stock, P2 sold, P3 sent back, P4 written off.
  const units: Serial[] = [
    unit('P1', 'in_stock', null),
    unit('P2', 'sold', { id: 9, number: 'INV-2026-009' }),
    unit('P3', 'void', null, 'Returned to supplier on credit note DN-2026-001'),
    unit('P4', 'void', null, 'Written off'),
  ];

  it('lists every unit the bill brought in, in the bill order, with the reason a unit cannot go back', () => {
    expect(creditSerialRows(item.serial_numbers, units, PURCHASE, 'inward')).toEqual([
      { serialNumber: 'P1', tickable: true, detail: null },
      { serialNumber: 'P2', tickable: false, detail: 'Now sold on INV-2026-009' },
      { serialNumber: 'P3', tickable: false, detail: 'Sent back on DN-2026-001' },
      { serialNumber: 'P4', tickable: false, detail: 'No longer in stock' },
    ]);
  });

  it('says "Already sent back" when the note number cannot be read, and "No longer in stock" for a unit that is not listed', () => {
    const rows = creditSerialRows(['P3', 'P9'], [unit('P3', 'void', null, 'Returned to supplier')], PURCHASE, 'inward');
    expect(rows.map((row) => row.detail)).toEqual(['Already sent back', 'No longer in stock']);
    expect(sentBackNoteNumber('Returned to supplier on credit note DN-2026-001')).toBe('DN-2026-001');
    expect(sentBackNoteNumber('Returned on credit note CN-1')).toBeNull();
  });

  it('only ticks an in-stock unit that came in on this very bill', () => {
    const other = { ...unit('P1', 'in_stock', null), purchase_invoice: { id: 7, invoice_number: 'PUR-7', invoice_date: '2026-12-01' } };
    expect(creditSerialRows(['P1'], [other], PURCHASE, 'inward')[0]).toEqual({ serialNumber: 'P1', tickable: false, detail: 'No longer in stock' });
  });

  it('ignores a voided duplicate of the same serial that belongs to another bill', () => {
    const elsewhere = { id: 7, invoice_number: 'PUR-7', invoice_date: '2026-11-20' };
    // Bill 7 was cancelled and re-entered as bill 1 with the same IMEIs: voided rows come last.
    const live = [unit('P1', 'in_stock', null), unit('P2', 'in_stock', null)];
    const voided = [
      { ...unit('P1', 'void', null, 'Cancelled'), purchase_invoice: elsewhere },
      { ...unit('P2', 'void', null, 'Returned to supplier on credit note DN-2026-005'), purchase_invoice: elsewhere },
    ];
    const rows = creditSerialRows(['P1', 'P2'], [...live, ...voided], PURCHASE, 'inward');
    expect(rows.map((row) => [row.tickable, row.detail])).toEqual([[true, null], [true, null]]);
    // Only the other bill's rows exist: nothing came in on this bill.
    expect(creditSerialRows(['P1'], voided, PURCHASE, 'inward')[0]).toEqual({ serialNumber: 'P1', tickable: false, detail: 'No longer in stock' });
  });

  it('reads an invoice number that contains a dot in the refusal message', () => {
    const msg = 'Serial P1 has already been sold on INV.2026.009. Cancel it first.';
    expect(refusedSerialMessage('P1', 'inward', msg)).toContain('it was sold on INV.2026.009. Cancel');
    expect(refusedSerialMessage('P1', 'inward', 'Serial P1 has already been sold on INV-9.')).toContain('sold on INV-9. Cancel');
  });

  it('counts only the tickable units and drops ticks that became disabled', () => {
    const rows = creditSerialRows(item.serial_numbers, units, PURCHASE, 'inward');
    expect(tickedCounter(['P1'], rows)).toBe('1 of 1 ticked');
    expect(keepTickable(['P1', 'P2'], rows)).toEqual(['P1']);
  });

  it('the customer side is unchanged', () => {
    expect(creditSerialRows(['P1'], [unit('P1', 'in_stock', null)], PURCHASE)[0].detail).toBe('Already returned');
  });

  it('sends the ticked serials in the bill order and leaves out a line with no ticks', () => {
    const lines = [
      { invoiceId: PURCHASE, invoiceItemId: 40, quantityKey: '1:40', serialLine: true },
      { invoiceId: PURCHASE, invoiceItemId: 41, quantityKey: '1:41', serialLine: true },
    ];
    expect(returnPayloadItems(lines, {}, { '1:40': ['P1', 'P4'], '1:41': [] })).toEqual([
      { invoice_id: PURCHASE, invoice_item_id: 40, quantity: 2, serial_numbers: ['P1', 'P4'] },
    ]);
  });

  it('has its own heading, none-left line and refusals', () => {
    expect(serialsCopy('inward')).toEqual({
      heading: 'Which ones are going back to the supplier?',
      noneLeft: 'None of the units on this bill can go back to the supplier.',
    });
    expect(serialsCopy('outward').heading).toBe('Which ones are coming back?');
    expect(refusedSerialMessage('DEMO-IMEI-0002', 'inward', 'Serial DEMO-IMEI-0002 has already been sold on INV-2026-009. Cancel that sale before returning it to the supplier')).toBe(
      "DEMO-IMEI-0002 can't go back to the supplier: it was sold on INV-2026-009. Cancel that sale first. The list is updated; tick the ones going back.",
    );
    expect(refusedSerialMessage('DEMO-IMEI-0002', 'inward', 'Serial DEMO-IMEI-0002 is no longer in stock')).toBe(
      "DEMO-IMEI-0002 can't go back to the supplier: it was already sent back on another note. The list is updated; tick the ones going back.",
    );
  });
});
