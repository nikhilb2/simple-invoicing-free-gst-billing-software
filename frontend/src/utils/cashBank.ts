import type { CompanyAccount, Payment, PaymentUpdate } from '../types/api';
import formatCurrency from './formatting';

export function inRegisterPeriod(fromDate: string, toDate: string) {
  const fromMs = new Date(`${fromDate}T00:00:00`).getTime();
  const endDate = new Date(`${toDate}T00:00:00`);
  const nextMidnightMs = endDate.setHours(24, 0, 0, 0);
  return (payment: Pick<Payment, 'date'>) => {
    const paymentMs = new Date(payment.date).getTime();
    return paymentMs >= fromMs && paymentMs < nextMidnightMs;
  };
}

/** Carry earlier register movements into the opening balance for this period. */
export function openingBalanceAt(
  accountOpening: number,
  payments: Pick<Payment, 'voucher_type' | 'amount' | 'account_id' | 'date'>[],
  accountId: number | null,
  fromMs: number,
): number {
  // API amounts are in two-decimal currency units; sum paise to avoid drift.
  const balancePaise = payments.reduce((balance, payment) => {
    if (payment.voucher_type !== 'receipt' && payment.voucher_type !== 'payment') return balance;
    if ((payment.account_id ?? null) !== accountId) return balance;
    if (!(new Date(payment.date).getTime() < fromMs)) return balance;
    const amountPaise = Math.round(payment.amount * 100);
    return balance + (payment.voucher_type === 'receipt' ? amountPaise : -amountPaise);
  }, Math.round(accountOpening * 100));
  return balancePaise / 100;
}

/** What an account holds today: opening balance plus every receipt, minus every payment. */
export function accountBalanceToday(
  accountOpening: number,
  payments: Pick<Payment, 'voucher_type' | 'amount' | 'account_id' | 'date'>[],
  accountId: number,
): number {
  return openingBalanceAt(accountOpening, payments, accountId, Number.MAX_SAFE_INTEGER);
}

/**
 * The Cash & Bank account list order (#1321): active accounts first, then the
 * turned-off ones in their own group, each keeping the order the API sent.
 */
export function groupCashBankAccounts<T extends Pick<CompanyAccount, 'is_active'>>(
  accounts: T[],
): { active: T[]; inactive: T[] } {
  return {
    active: accounts.filter((account) => account.is_active),
    inactive: accounts.filter((account) => !account.is_active),
  };
}

export type DeactivateBalanceState =
  | { status: 'loading' }
  | { status: 'ready'; balance: number }
  | { status: 'failed' };

/**
 * The body of the Deactivate confirmation (#1321). The balance sentence only
 * appears when there is a balance worth naming, and the invoice sentence only
 * when the account is shown on invoice PDFs.
 */
export function deactivateAccountMessage(
  balanceState: DeactivateBalanceState,
  displayOnInvoice: boolean,
  currencyCode = 'INR',
): string {
  if (balanceState.status === 'loading') return 'Checking its balance...';
  const base =
    "You can't pick it on new bills or payments. Its past entries stay in your books, " +
    'and you can activate it again any time.';
  let message: string;
  if (balanceState.status === 'failed') {
    message = `We couldn't check its balance. It may still have money in it. ${base}`;
  } else if (balanceState.balance > 0) {
    message = `It still has ${formatCurrency(balanceState.balance, currencyCode)}. ${base}`;
  } else if (balanceState.balance < 0) {
    message = `Its balance is ${formatCurrency(balanceState.balance, currencyCode)}. ${base}`;
  } else {
    message = base;
  }
  if (displayOnInvoice) {
    message += ' Its bank details will stop showing on your invoices.';
  }
  return message;
}

export type CashBankEditingEntry = {
  id: number;
  voucher_type: 'receipt' | 'payment';
  amount: number;
  date: string;
  notes: string;
  ledger_id: number | null;
  reference: string | null;
  mode: string | null;
};

export type CashBankEntryForm = {
  entryType: 'debit' | 'credit';
  amount: number;
  date: string;
  description: string;
};

/**
 * Payload for saving an edit from the Cash & Bank register. It deliberately
 * never carries invoice_allocations: omitting that field tells the backend
 * to leave the payment's existing allocations alone, while sending an empty
 * list would delete them. The original reference is sent back so an edit
 * does not clear it, and a ledger linked payment keeps its original mode;
 * only an account only entry (ledger_id == null) takes the account type as
 * its mode, as before.
 */
export function buildCashBankEditPayload(
  editingEntry: CashBankEditingEntry,
  selectedAccount: { id: number; account_type: string } | null,
  entryForm: CashBankEntryForm,
): PaymentUpdate {
  const voucherType = entryForm.entryType === 'debit' ? 'payment' : 'receipt';
  return {
    voucher_type: voucherType,
    amount: entryForm.amount,
    // No selected account is the Unallocated view: the entry stays unallocated.
    account_id: selectedAccount?.id ?? null,
    date: `${entryForm.date}T00:00:00`,
    mode:
      editingEntry.ledger_id != null || selectedAccount == null
        ? (editingEntry.mode ?? undefined)
        : selectedAccount.account_type,
    reference: editingEntry.reference ?? undefined,
    notes: entryForm.description.trim(),
  };
}

/**
 * The account a new receipt or payment form starts on: the first cash
 * account, else the first account, else none (Unallocated). Every new company
 * gets a "Cash" account, so a form only starts Unallocated when the company has
 * no account at all.
 */
export function defaultPaymentAccountId(
  accounts: Pick<CompanyAccount, 'id' | 'account_type'>[],
): number | null {
  const cash = accounts.find((account) => account.account_type === 'cash');
  return (cash ?? accounts[0])?.id ?? null;
}

/**
 * The account a payment's mode points to (#1170): Cash goes to the Cash
 * account; UPI, bank transfer and cheque go to the company's bank account. With
 * several banks it is the remembered one (last used for such a payment), else
 * the first bank. Null when there is no such account, or the mode is unknown,
 * so the form keeps whatever account it has.
 */
export function accountForPaymentMode(
  accounts: Pick<CompanyAccount, 'id' | 'account_type'>[],
  mode: string,
  rememberedBankId: number | null = null,
): number | null {
  if (mode === 'cash') {
    return accounts.find((account) => account.account_type === 'cash')?.id ?? null;
  }
  if (mode === 'upi' || mode === 'bank' || mode === 'cheque') {
    const banks = accounts.filter((account) => account.account_type === 'bank');
    return banks.find((bank) => bank.id === rememberedBankId)?.id ?? banks[0]?.id ?? null;
  }
  return null;
}
