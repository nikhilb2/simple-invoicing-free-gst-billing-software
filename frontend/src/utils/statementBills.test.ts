import { describe, expect, it } from 'vitest';
import type { LedgerStatementEntry } from '../types/api';
import {
  billNumber,
  billStatusChip,
  filterStatementEntries,
  ourNumberBeside,
  statementFilterSummary,
} from './statementBills';

function bill(overrides: Partial<LedgerStatementEntry> = {}): LedgerStatementEntry {
  return {
    entry_id: 1,
    entry_type: 'invoice',
    date: '2026-12-01',
    voucher_type: 'Purchase',
    reference_number: 'PINV-2026-001',
    particulars: 'Purchase bill',
    debit: 0,
    credit: 8400,
    balance: -8400,
    payment_status: 'unpaid',
    remaining_amount: 8400,
    ...overrides,
  };
}

const paid = bill({ entry_id: 1, supplier_invoice_number: 'SGT/241', payment_status: 'paid', remaining_amount: 0 });
const part = bill({ entry_id: 2, supplier_invoice_number: 'SGT/256', payment_status: 'partial', remaining_amount: 2720 });
const unpaid = bill({ entry_id: 3, remaining_amount: 3360 });
const payment = bill({ entry_id: 4, entry_type: 'payment', voucher_type: 'Payment', payment_status: null });
const creditNote = bill({ entry_id: 5, entry_type: 'credit_note', payment_status: null });

describe('bill numbers', () => {
  it("titles a bill with the supplier's number and keeps ours beside it", () => {
    expect(billNumber(paid, paid.reference_number)).toBe('SGT/241');
    expect(ourNumberBeside(paid)).toBe('PINV-2026-001');
  });

  it('falls back to our number, with nothing beside it', () => {
    expect(billNumber(unpaid, unpaid.reference_number)).toBe('PINV-2026-001');
    expect(ourNumberBeside(unpaid)).toBeNull();
    expect(billNumber({ supplier_invoice_number: null }, null)).toBeNull();
  });
});

describe('billStatusChip', () => {
  it('says what is left on a part-paid bill only', () => {
    expect(billStatusChip(paid, 'INR')?.label).toBe('Paid');
    expect(billStatusChip(part, 'INR')?.label).toBe('Part paid · ₹2,720.00 left');
    expect(billStatusChip(unpaid, 'INR')?.label).toBe('Unpaid');
  });

  it('says what is left on an unpaid bill too when the balance is hidden', () => {
    expect(billStatusChip(unpaid, 'INR', true)?.label).toBe('Unpaid · ₹3,360.00 left');
    expect(billStatusChip(paid, 'INR', true)?.label).toBe('Paid');
  });

  it('gives other rows no chip', () => {
    expect(billStatusChip(payment, 'INR')).toBeNull();
    expect(billStatusChip(creditNote, 'INR')).toBeNull();
  });
});

describe('statement filter', () => {
  const entries = [paid, part, payment, unpaid, creditNote];

  it('keeps every row under All', () => {
    expect(filterStatementEntries(entries, 'all')).toEqual(entries);
  });

  it('counts part-paid bills as unpaid and drops rows that are not bills', () => {
    expect(filterStatementEntries(entries, 'unpaid')).toEqual([part, unpaid]);
    expect(filterStatementEntries(entries, 'paid')).toEqual([paid]);
  });

  it('sums what is left to pay a supplier or collect from a customer', () => {
    expect(statementFilterSummary([part, unpaid], 'unpaid', 'INR')).toBe('2 unpaid bills · ₹6,080.00 left to pay');
    const sale = bill({ voucher_type: 'Sales', remaining_amount: 500 });
    expect(statementFilterSummary([sale], 'unpaid', 'INR')).toBe('1 unpaid bill · ₹500.00 left to collect');
  });

  it('keeps the two sides apart for a party that is both', () => {
    const sale = bill({ voucher_type: 'Sales', remaining_amount: 500 });
    expect(statementFilterSummary([sale, unpaid], 'unpaid', 'INR')).toBe(
      '2 unpaid bills · ₹500.00 left to collect · ₹3,360.00 left to pay',
    );
  });

  it('only counts paid bills, and says nothing under All or for an empty list', () => {
    expect(statementFilterSummary([paid], 'paid', 'INR')).toBe('1 paid bill');
    expect(statementFilterSummary([paid], 'all', 'INR')).toBeNull();
    expect(statementFilterSummary([], 'unpaid', 'INR')).toBeNull();
  });
});
