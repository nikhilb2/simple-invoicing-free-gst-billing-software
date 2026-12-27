import formatCurrency from './formatting';
import { toLocalDateTimeInput } from './dateRanges';
import { endOfIndiaTodayInput, indiaToday } from './invoiceRepeat';

/**
 * Shared rules for the date and amount of a receipt, payment or Cash & Bank entry (#1809).
 * The server refuses a receipt or payment dated after today in India (#1764); these
 * checks say so under the field before any request is sent. The date texts are the server's.
 */

/** `datetime-local` for the ledger forms, `date` for Cash & Bank. */
export type PaymentDateInputType = 'datetime-local' | 'date';

export const RECEIPT_DATE_AFTER_TODAY =
  'The receipt date can’t be after today. For a post-dated cheque, record it on the cheque’s date.';
export const PAYMENT_DATE_AFTER_TODAY = 'The payment date can’t be after today.';
export const ENTRY_DATE_AFTER_TODAY = 'The date can’t be after today.';
export const DATE_REQUIRED = 'Enter a date.';
export const AMOUNT_NOT_POSITIVE = 'Enter an amount more than 0';
/**
 * The most a receipt, payment or Cash & Bank entry can be: ₹9,99,99,999.99. The server takes
 * amounts below MONEY_STORAGE_CUTOFF (99999999.995) in backend/src/core/document_limits.py;
 * 99999999.99 is the highest of those to 2 decimals. Keep the two in step.
 */
export const PAYMENT_AMOUNT_MAX = 99_999_999.99;
/** The too-big text, with the limit written by the app's own Indian currency formatter. */
export function amountTooBigText(): string {
  return `Enter an amount up to ${formatCurrency(PAYMENT_AMOUNT_MAX, 'INR')}`;
}
/** The same text as every other money field (useFormFieldErrors). */
export const AMOUNT_TOO_PRECISE = 'Use up to 2 decimals.';

/** The `max` of the date field: today in India, whatever the browser's timezone. */
export function paymentDateMax(type: PaymentDateInputType, now: Date = new Date()): string {
  return type === 'date' ? indiaToday(now) : endOfIndiaTodayInput(now);
}

/** What a new form starts on: now, but never later than today in India (a browser east of India can be a day ahead). */
export function defaultPaymentDateInput(type: PaymentDateInputType = 'datetime-local', now: Date = new Date()): string {
  if (type === 'date') return indiaToday(now);
  const local = toLocalDateTimeInput(now);
  const max = paymentDateMax(type, now);
  return local > max ? max : local;
}

export interface PaymentFieldProblems {
  amount?: string;
  date?: string;
}

export interface PaymentFieldInput {
  amount: number;
  date: string;
  /** receipt / payment name their word in the message; opening_balance is not checked. */
  voucherType: string;
  /** Cash & Bank says "The date" for both types. */
  plainDateWording?: boolean;
  /** Editing: the date the entry has now. The server only checks a date that was changed. */
  storedDate?: string | null;
  now?: Date;
}

/** True while the amount is empty, 0, minus or above the limit: no allocation line is meaningful then. */
export function isAmountOutOfRange(amount: number): boolean {
  return !(amount > 0) || amount > PAYMENT_AMOUNT_MAX;
}

/** The message under the Amount box, or undefined when the amount may be sent. Used on blur and on Save. */
export function paymentAmountProblem(amount: number): string | undefined {
  // What the browser's required, min="0.01" and step="0.01" on Amount used to refuse.
  if (!(amount > 0)) return AMOUNT_NOT_POSITIVE;
  if (amount > PAYMENT_AMOUNT_MAX) return amountTooBigText();
  if (Math.abs(amount * 100 - Math.round(amount * 100)) > 1e-6) return AMOUNT_TOO_PRECISE;
  return undefined;
}

/** Problems under Amount and Date, keyed by field. Empty when the form may be sent. */
export function paymentFieldProblems(input: PaymentFieldInput): PaymentFieldProblems {
  const problems: PaymentFieldProblems = {};
  const amountProblem = paymentAmountProblem(input.amount);
  if (amountProblem) problems.amount = amountProblem;

  // A half-typed date reads as empty too; the server answers either with its raw "valid datetime" text.
  if (!input.date) {
    problems.date = DATE_REQUIRED;
    return problems;
  }
  if (input.voucherType === 'opening_balance') return problems;
  const day = input.date.slice(0, 10);
  if (input.storedDate && input.storedDate.slice(0, 10) === day) return problems;
  if (day > indiaToday(input.now)) {
    problems.date = input.plainDateWording
      ? ENTRY_DATE_AFTER_TODAY
      : input.voucherType === 'payment'
        ? PAYMENT_DATE_AFTER_TODAY
        : RECEIPT_DATE_AFTER_TODAY;
  }
  return problems;
}

/** The id of the first field with a problem, in page order. */
export function firstProblemField(problems: PaymentFieldProblems, ids: { amount: string; date: string }): string | null {
  if (problems.amount) return ids.amount;
  if (problems.date) return ids.date;
  return null;
}
