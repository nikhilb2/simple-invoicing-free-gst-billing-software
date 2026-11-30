import formatCurrency from './formatting';

/**
 * "Record payment" on one bill (#1170): the words and choices of the short
 * sheet, kept here so they can be tested without rendering the dialog.
 */

export type PaymentMode = 'cash' | 'upi' | 'bank' | 'cheque';

/** The chips, in the order the sheet shows them. Saved `mode` values are unchanged. */
export const PAYMENT_MODES: { value: PaymentMode; label: string }[] = [
  { value: 'cash', label: 'Cash' },
  { value: 'upi', label: 'UPI' },
  { value: 'bank', label: 'Bank transfer' },
  { value: 'cheque', label: 'Cheque' },
];

function isPaymentMode(value: unknown): value is PaymentMode {
  return PAYMENT_MODES.some((mode) => mode.value === value);
}

function lastModeKey(companyId: string | null): string {
  return `payment_last_mode:${companyId ?? 'none'}`;
}

/** The mode used for this company's last payment, else Cash. */
export function readLastPaymentMode(companyId: string | null): PaymentMode {
  try {
    const stored = localStorage.getItem(lastModeKey(companyId));
    return isPaymentMode(stored) ? stored : 'cash';
  } catch {
    return 'cash';
  }
}

export function rememberPaymentMode(companyId: string | null, mode: string): void {
  if (!isPaymentMode(mode)) return;
  try {
    localStorage.setItem(lastModeKey(companyId), mode);
  } catch {
    /* private window or storage blocked: the sheet just starts on Cash next time */
  }
}

function lastBankKey(companyId: string | null): string {
  return `payment_last_bank:${companyId ?? 'none'}`;
}

/** The bank account used for this company's last UPI, bank transfer or cheque payment, if remembered. */
export function readLastPaymentBank(companyId: string | null): number | null {
  try {
    const id = Number(localStorage.getItem(lastBankKey(companyId)));
    return Number.isInteger(id) && id > 0 ? id : null;
  } catch {
    return null;
  }
}

export function rememberPaymentBank(companyId: string | null, accountId: number | null): void {
  if (accountId === null) return;
  try {
    localStorage.setItem(lastBankKey(companyId), String(accountId));
  } catch {
    /* storage blocked: the sheet just starts on the first bank next time */
  }
}

/** Rounds to 2 decimals, half up, without float surprises (100.456 is 100.46, 1.005 is 1.01). */
export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/** What stays due on the bill once this payment (and any TDS on it) is applied. */
export function stillDueAfter(billDue: number, allocated: number, tds = 0): number {
  const left = billDue - (Number(allocated) || 0) - (Number(tds) || 0);
  return left < 0.005 ? 0 : Math.round(left * 100) / 100;
}

/** The live line above Save. */
export function stillDueSentence(stillDue: number, currencyCode = 'INR'): string {
  return stillDue <= 0
    ? 'After this, nothing is due on this bill.'
    : `After this, ${formatCurrency(stillDue, currencyCode)} is still due on this bill.`;
}

/** The hint under the amount: plain while it is the full due, with the figure otherwise. */
export function amountHint(amount: number, billDue: number, currencyCode = 'INR'): string {
  return Math.abs(amount - billDue) < 0.005
    ? 'Full amount due on this bill.'
    : `Full amount due on this bill is ${formatCurrency(billDue, currencyCode)}.`;
}

/** The amber line when more is received than the bill asks for; null when it is not more. */
export function overpaymentSentence(
  amount: number,
  billDue: number,
  ledgerName: string,
  currencyCode = 'INR',
): string | null {
  const extra = Math.round((amount - billDue) * 100) / 100;
  if (!(billDue >= 0) || extra < 0.005) return null;
  return `That is ${formatCurrency(extra, currencyCode)} more than this bill. The extra stays with ${ledgerName} as advance.`;
}

/** The success toast, from the saved payment's amount and the refreshed bill. */
export function paymentReceivedMessage(
  amount: number,
  ledgerName: string,
  billLabel: string,
  stillDue: number,
  currencyCode = 'INR',
): string {
  const received = `${formatCurrency(amount, currencyCode)} received from ${ledgerName}.`;
  return stillDue > 0.005
    ? `${received} ${formatCurrency(stillDue, currencyCode)} still due on ${billLabel}.`
    : `${received} ${billLabel} is paid.`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * The date line: "Today, 28 Nov", "Yesterday, 27 Nov", or "26 Nov" (with the
 * year when it is not this year). `value` is a datetime-local value in local time.
 */
export function paymentDateLabel(value: string, now: Date = new Date()): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return 'No date';
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const short = `${day} ${MONTHS[month - 1]}`;
  const sameDay = (d: Date) => d.getFullYear() === year && d.getMonth() + 1 === month && d.getDate() === day;
  if (sameDay(now)) return `Today, ${short}`;
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (sameDay(yesterday)) return `Yesterday, ${short}`;
  return year === now.getFullYear() ? short : `${short} ${year}`;
}

/** "Enter the amount received." when the amount cannot be saved, else null. */
export function amountError(amount: number): string | null {
  return amount > 0 ? null : 'Enter the amount received.';
}

/** Parses what was typed in the amount box ("1,113.50" too), rounded to 2 decimals; 0 when it is not a number. */
export function parseAmount(text: string): number {
  const value = parseFloat(text.replace(/,/g, '').trim());
  return Number.isFinite(value) ? roundMoney(value) : 0;
}
