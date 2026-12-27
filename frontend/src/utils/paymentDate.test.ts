import { describe, expect, it } from 'vitest';
import {
  AMOUNT_NOT_POSITIVE,
  PAYMENT_AMOUNT_MAX,
  amountTooBigText,
  isAmountOutOfRange,
  paymentAmountProblem,
  DATE_REQUIRED,
  ENTRY_DATE_AFTER_TODAY,
  PAYMENT_DATE_AFTER_TODAY,
  RECEIPT_DATE_AFTER_TODAY,
  defaultPaymentDateInput,
  firstProblemField,
  paymentDateMax,
  paymentFieldProblems,
} from './paymentDate';

// 21:00 UTC on 15 Dec is 02:30 IST on 16 Dec: a browser in UTC still says 15 Dec.
const NEAR_MIDNIGHT_IST = new Date('2026-12-15T21:00:00Z');
// 18:29 UTC on 15 Dec is 23:59 IST on 15 Dec.
const LATE_EVENING_IST = new Date('2026-12-15T18:29:00Z');

describe('paymentDateMax (#1809)', () => {
  it('is the end of today in India for the ledger field and today for Cash & Bank', () => {
    expect(paymentDateMax('datetime-local', NEAR_MIDNIGHT_IST)).toBe('2026-12-16T23:59');
    expect(paymentDateMax('date', NEAR_MIDNIGHT_IST)).toBe('2026-12-16');
    expect(paymentDateMax('date', LATE_EVENING_IST)).toBe('2026-12-15');
  });
});

describe('paymentFieldProblems: the date (#1809)', () => {
  const base = { amount: 100, voucherType: 'receipt', now: NEAR_MIDNIGHT_IST };

  it('refuses tomorrow with the server’s text for each form', () => {
    expect(paymentFieldProblems({ ...base, date: '2026-12-17T10:00' }).date).toBe(RECEIPT_DATE_AFTER_TODAY);
    expect(paymentFieldProblems({ ...base, voucherType: 'payment', date: '2026-12-17T10:00' }).date).toBe(PAYMENT_DATE_AFTER_TODAY);
    expect(paymentFieldProblems({ ...base, date: '2026-12-17', plainDateWording: true }).date).toBe(ENTRY_DATE_AFTER_TODAY);
    expect(paymentFieldProblems({ ...base, voucherType: 'payment', date: '2026-12-17', plainDateWording: true }).date).toBe(ENTRY_DATE_AFTER_TODAY);
  });

  it('uses the exact texts of the issue', () => {
    expect(RECEIPT_DATE_AFTER_TODAY).toBe('The receipt date can’t be after today. For a post-dated cheque, record it on the cheque’s date.');
    expect(PAYMENT_DATE_AFTER_TODAY).toBe('The payment date can’t be after today.');
    expect(ENTRY_DATE_AFTER_TODAY).toBe('The date can’t be after today.');
  });

  it('lets today pass between 00:00 and 05:30 IST, when a browser in UTC is a day behind', () => {
    expect(paymentFieldProblems({ ...base, date: '2026-12-16T02:30' })).toEqual({});
    expect(paymentFieldProblems({ ...base, date: '2026-12-16', plainDateWording: true })).toEqual({});
  });

  it('lets today pass at 23:59 IST, and refuses the next day', () => {
    const now = LATE_EVENING_IST;
    expect(paymentFieldProblems({ ...base, now, date: '2026-12-15T23:59' })).toEqual({});
    expect(paymentFieldProblems({ ...base, now, date: '2026-12-16T00:00' }).date).toBe(RECEIPT_DATE_AFTER_TODAY);
  });

  it('does not check an opening balance', () => {
    expect(paymentFieldProblems({ ...base, voucherType: 'opening_balance', date: '2027-01-01T00:00' })).toEqual({});
  });

  it('does not check an edit whose date is as stored, but does check a changed one', () => {
    const storedDate = '2026-12-25T10:00:00';
    expect(paymentFieldProblems({ ...base, date: '2026-12-25T10:00', storedDate })).toEqual({});
    expect(paymentFieldProblems({ ...base, date: '2026-12-25T18:30', storedDate })).toEqual({});
    expect(paymentFieldProblems({ ...base, date: '2026-12-26T10:00', storedDate }).date).toBe(RECEIPT_DATE_AFTER_TODAY);
  });

  it('asks for a date that is empty or half typed, on every form', () => {
    expect(paymentFieldProblems({ ...base, date: '' }).date).toBe(DATE_REQUIRED);
    expect(paymentFieldProblems({ ...base, date: '', plainDateWording: true, storedDate: '2026-12-01' }).date).toBe(DATE_REQUIRED);
  });
});

describe('paymentFieldProblems: the amount, what the browser used to check (#1809)', () => {
  const base = { date: '2026-12-16T10:00', voucherType: 'receipt', now: NEAR_MIDNIGHT_IST };

  it('refuses an empty, zero or negative amount (required, min)', () => {
    expect(paymentFieldProblems({ ...base, amount: 0 }).amount).toBe(AMOUNT_NOT_POSITIVE);
    expect(paymentFieldProblems({ ...base, amount: -5 }).amount).toBe(AMOUNT_NOT_POSITIVE);
    expect(paymentFieldProblems({ ...base, amount: Number.NaN }).amount).toBe(AMOUNT_NOT_POSITIVE);
  });

  it('refuses an amount above the limit, in the app\'s Indian format', () => {
    expect(paymentFieldProblems({ ...base, amount: 1000000000000 }).amount).toBe('Enter an amount up to ₹9,99,99,999.99');
    expect(paymentFieldProblems({ ...base, amount: 100000000 }).amount).toBe(amountTooBigText());
    expect(paymentFieldProblems({ ...base, amount: 99999999.99 }).amount).toBeUndefined();
    expect(PAYMENT_AMOUNT_MAX).toBe(99999999.99);
  });

  it('checks the amount alone for the blur check', () => {
    expect(paymentAmountProblem(-50)).toBe('Enter an amount more than 0');
    expect(paymentAmountProblem(0)).toBe('Enter an amount more than 0');
    expect(paymentAmountProblem(1e12)).toBe('Enter an amount up to ₹9,99,99,999.99');
    expect(paymentAmountProblem(1.005)).toBe('Use up to 2 decimals.');
    expect(paymentAmountProblem(250)).toBeUndefined();
  });

  it('says an amount is out of range for 0, minus, NaN and too big, not for a valid one', () => {
    expect([0, -50, Number.NaN, 1e12, 100000000].map(isAmountOutOfRange)).toEqual([true, true, true, true, true]);
    expect([0.01, 250, 99999999.99].map(isAmountOutOfRange)).toEqual([false, false, false]);
  });

  it('refuses more than 2 decimals (step) and accepts 2', () => {
    expect(paymentFieldProblems({ ...base, amount: 1.005 }).amount).toBe('Use up to 2 decimals.');
    expect(paymentFieldProblems({ ...base, amount: 0.1 + 0.2 }).amount).toBeUndefined();
    expect(paymentFieldProblems({ ...base, amount: 1113.5 }).amount).toBeUndefined();
    expect(paymentFieldProblems({ ...base, amount: 0.01 }).amount).toBeUndefined();
  });

  it('reports both fields, and the first in page order is Amount', () => {
    const problems = paymentFieldProblems({ ...base, amount: 0, date: '2026-12-17T10:00' });
    expect(problems.amount).toBeDefined();
    expect(problems.date).toBeDefined();
    expect(firstProblemField(problems, { amount: 'a', date: 'd' })).toBe('a');
    expect(firstProblemField({ date: 'x' }, { amount: 'a', date: 'd' })).toBe('d');
    expect(firstProblemField({}, { amount: 'a', date: 'd' })).toBeNull();
  });
});

describe('defaultPaymentDateInput (#1809)', () => {
  it('is today in India for Cash & Bank, whatever the clock of the browser', () => {
    expect(defaultPaymentDateInput('date', NEAR_MIDNIGHT_IST)).toBe('2026-12-16');
  });

  it('never starts a datetime field after the end of today in India', () => {
    // A browser far east of India can be a day ahead; the result is never above max.
    const now = new Date('2026-12-15T21:00:00Z');
    expect(defaultPaymentDateInput('datetime-local', now) <= paymentDateMax('datetime-local', now)).toBe(true);
  });
});
