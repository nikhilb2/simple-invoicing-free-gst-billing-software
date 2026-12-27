import { useCallback, useEffect, useRef, useState } from 'react';
import axios from 'axios';
import api, { getApiErrorMessage } from '../api/client';
import type { CompanyAccount, OutstandingInvoice, Payment, PaymentCreate, PaymentInvoiceAllocation } from '../types/api';
import { fetchInvoiceById, fetchOutstandingInvoices } from '../features/invoices/api';
import formatCurrency from '../utils/formatting';
import { dueBadgeLabel, formatInvoiceDateLabel } from '../utils/invoiceDueDate';
import { remainingAmount } from '../utils/validateAllocations';
import { totalTds, validateTdsAllocations } from '../utils/tds';
import TdsAllocationFields from './TdsAllocationFields';
import EmptyState from './EmptyState';
import ModalCloseButton from './ModalCloseButton';
import { useFY } from '../context/FYContext';
import FYDateWarning from './FYDateWarning';
import PaymentModeAccount from './PaymentModeAccount';
import { useEscapeClose } from '../hooks/useEscapeClose';
import { useDialogFocus } from '../hooks/useDialogFocus';
import { defaultPaymentDateInput, firstProblemField, isAmountOutOfRange, paymentAmountProblem, paymentFieldProblems, type PaymentFieldProblems } from '../utils/paymentDate';
import { PaymentDateField } from './PaymentFields';
import { endOfIndiaTodayInput } from '../utils/invoiceRepeat';
import { accountForPaymentMode, defaultPaymentAccountId } from '../utils/cashBank';
import { activeCompanyId } from '../utils/getStarted';
import { revealFieldError } from '../pages/catalogue/productFormRules';
import {
  PAYMENT_MODES,
  amountError,
  amountHint,
  overpaymentSentence,
  parseAmount,
  paymentDateLabel,
  paymentReceivedMessage,
  readLastPaymentBank,
  readLastPaymentMode,
  rememberPaymentBank,
  rememberPaymentMode,
  roundMoney,
  stillDueAfter,
  stillDueSentence,
  type PaymentMode,
} from '../utils/paymentSheet';

interface ReceiptModalProps {
  ledgerId: number;
  ledgerName: string;
  currencyCode?: string;
  /**
   * Opens the short "Payment received" sheet for this bill (#1170), with the
   * bill ticked and its remaining amount filled in. Without it: the whole
   * receipt form.
   */
  invoiceId?: number;
  /** The bill's number, shown in the sheet's header before the open-invoices list loads. */
  invoiceNumber?: string | null;
  /** What is due on the bill, so the amount is filled in from the first paint. */
  amountDue?: number;
  onClose: () => void;
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
}

function sumAllocatedAmount(allocations: PaymentInvoiceAllocation[] | undefined): number {
  return (allocations ?? []).reduce((total, allocation) => total + Number(allocation.allocated_amount || 0), 0);
}

function buildSuggestedAllocations(invoices: OutstandingInvoice[]): PaymentInvoiceAllocation[] {
  return invoices
    .filter((invoice) => (invoice.suggested_allocation_amount || 0) > 0)
    .map((invoice) => ({
      invoice_id: invoice.id,
      invoice_number: invoice.invoice_number,
      invoice_date: invoice.invoice_date,
      due_date: invoice.due_date,
      allocated_amount: invoice.suggested_allocation_amount || 0,
    }));
}

function upsertAllocation(
  allocations: PaymentInvoiceAllocation[] | undefined,
  invoice: OutstandingInvoice,
  allocatedAmount: number,
): PaymentInvoiceAllocation[] {
  const nextAllocations = [...(allocations ?? [])];
  const existingIndex = nextAllocations.findIndex((allocation) => allocation.invoice_id === invoice.id);
  const nextAllocation: PaymentInvoiceAllocation = {
    invoice_id: invoice.id,
    invoice_number: invoice.invoice_number,
    invoice_date: invoice.invoice_date,
    due_date: invoice.due_date,
    allocated_amount: allocatedAmount,
  };

  if (existingIndex >= 0) {
    nextAllocations[existingIndex] = { ...nextAllocations[existingIndex], ...nextAllocation };
    return nextAllocations;
  }

  return [...nextAllocations, nextAllocation];
}

function removeAllocation(allocations: PaymentInvoiceAllocation[] | undefined, invoiceId: number): PaymentInvoiceAllocation[] {
  return (allocations ?? []).filter((allocation) => allocation.invoice_id !== invoiceId);
}

const SAVE_FAILED = 'Could not save the payment. Check your internet and try again.';

export default function ReceiptModal({
  ledgerId,
  ledgerName,
  currencyCode = 'INR',
  invoiceId,
  invoiceNumber,
  amountDue,
  onClose,
  onSuccess,
  onError,
}: ReceiptModalProps) {
  const { activeFY } = useFY();
  // Opened for one bill: the short "Payment received" sheet (#1170). Without a
  // bill it is the whole receipt form, as before.
  const isSheet = invoiceId !== undefined;
  const submittingRef = useRef(false);
  const closeUnlessSaving = useCallback(() => {
    if (!submittingRef.current) onClose();
  }, [onClose]);

  const panelRef = useRef<HTMLDivElement>(null);
  const amountInputRef = useRef<HTMLInputElement>(null);

  useEscapeClose(closeUnlessSaving);
  useDialogFocus(panelRef, { initialFocus: amountInputRef });

  const [companyId] = useState(activeCompanyId);
  const [lastBankId] = useState(() => (isSheet ? readLastPaymentBank(companyId) : null));
  const [form, setForm] = useState<PaymentCreate>(() => {
    const prefilled = isSheet && amountDue !== undefined && amountDue > 0 ? amountDue : 0;
    return {
      ledger_id: ledgerId,
      voucher_type: 'receipt',
      amount: prefilled,
      account_id: null,
      date: defaultPaymentDateInput(),
      mode: isSheet ? readLastPaymentMode(companyId) : '',
      reference: '',
      notes: '',
      // The bill is ticked from the start; the open-invoices list fills in its details.
      invoice_allocations: prefilled > 0 && invoiceId !== undefined
        ? [{ invoice_id: invoiceId, invoice_number: invoiceNumber ?? null, allocated_amount: prefilled }]
        : [],
    };
  });
  const [amountText, setAmountText] = useState(() => (form.amount > 0 ? String(form.amount) : ''));
  const [amountErrorText, setAmountErrorText] = useState('');
  const [formError, setFormError] = useState('');
  // The whole form's Amount and Date problems found on save, under the fields (#1809).
  const [fullProblems, setFullProblems] = useState<PaymentFieldProblems>({});
  const [showDetails, setShowDetails] = useState(false);
  const [showDate, setShowDate] = useState(false);
  const [showOtherBills, setShowOtherBills] = useState(false);
  const [companyAccounts, setCompanyAccounts] = useState<CompanyAccount[]>([]);
  const [accountsLoaded, setAccountsLoaded] = useState(false);
  const [outstandingLoaded, setOutstandingLoaded] = useState(false);
  const [slowLoad, setSlowLoad] = useState(false);
  const [outstandingInvoices, setOutstandingInvoices] = useState<OutstandingInvoice[]>([]);
  const [loadingOutstanding, setLoadingOutstanding] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const preselected = useRef(false);
  // True while the only allocation is the preselected invoice and the owner has
  // not touched allocations: it then follows min(amount, remaining).
  const followAmount = useRef(isSheet);
  // The owner typed an amount: the open-invoices list must not overwrite it.
  const amountTouched = useRef(false);
  // The owner picked "Money went to": the mode chips stop moving the account.
  const accountTouched = useRef(false);

  // Load company accounts
  useEffect(() => {
    let cancelled = false;
    api.get<CompanyAccount[]>('/company-accounts/')
      .then((res) => {
        if (cancelled) return;
        setCompanyAccounts(res.data);
        setAccountsLoaded(true);
        // Start on the account the chosen mode points to, else the company's
        // Cash account, rather than Unallocated.
        setForm((f) => (f.account_id == null
          ? { ...f, account_id: (isSheet ? accountForPaymentMode(res.data, f.mode ?? '', lastBankId) : null) ?? defaultPaymentAccountId(res.data) }
          : f));
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [isSheet, lastBankId]);

  // Load outstanding invoices when amount or voucher type changes
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        setLoadingOutstanding(true);
        const invoices = await fetchOutstandingInvoices({
          ledgerId,
          voucherType: 'receipt',
          amount: form.amount > 0 ? form.amount : undefined,
        });
        if (!cancelled) {
          setOutstandingInvoices(invoices);
          setOutstandingLoaded(true);
        }
      } catch (err) {
        if (!cancelled) {
          onError(getApiErrorMessage(err, 'Unable to load outstanding invoices'));
        }
      } finally {
        if (!cancelled) {
          setLoadingOutstanding(false);
        }
      }
    })();
    return () => { cancelled = true; };
  }, [ledgerId, form.amount]);

  // Once the ledger's open invoices arrive, tick the one we were opened for and
  // fill the amount with what is left on it. Done once, so later edits stick.
  useEffect(() => {
    if (invoiceId === undefined || preselected.current || outstandingInvoices.length === 0) return;
    const target = outstandingInvoices.find((invoice) => invoice.id === invoiceId);
    if (!target) return;
    preselected.current = true;
    if (!amountTouched.current) {
      setAmountText(target.remaining_amount > 0 ? target.remaining_amount.toFixed(2) : '');
    }
    setForm((f) => {
      const amount = amountTouched.current ? f.amount : target.remaining_amount;
      return {
        ...f,
        amount,
        invoice_allocations: followAmount.current
          ? upsertAllocation(removeAllocation(f.invoice_allocations, target.id), target, Math.min(amount, target.remaining_amount))
          : f.invoice_allocations,
      };
    });
  }, [invoiceId, outstandingInvoices]);

  // Reset search when closing
  useEffect(() => {
    return () => setSearchQuery('');
  }, []);

  const bill = invoiceId === undefined ? undefined : outstandingInvoices.find((invoice) => invoice.id === invoiceId);
  // What is due on the bill: from the open-invoices list once it is in, from the caller until then.
  const billDue = bill?.remaining_amount ?? amountDue;
  const billLabel = bill?.invoice_number || invoiceNumber || (invoiceId !== undefined ? `#${invoiceId}` : '');

  // Save waits for the bill's due; after about 300 ms it says so.
  const billKnown = billDue !== undefined;
  useEffect(() => {
    if (!isSheet || billKnown) return;
    const timer = window.setTimeout(() => setSlowLoad(true), 300);
    return () => window.clearTimeout(timer);
  }, [isSheet, billKnown]);

  function changeAmount(nextAmount: number) {
    setForm((f) => {
      const only = f.invoice_allocations ?? [];
      if (followAmount.current && billDue !== undefined && invoiceId !== undefined
        && (only.length === 0 || (only.length === 1 && only[0].invoice_id === invoiceId))) {
        return {
          ...f,
          amount: nextAmount,
          invoice_allocations: nextAmount > 0
            ? [{ ...(only[0] ?? { invoice_id: invoiceId, invoice_number: invoiceNumber ?? null }), allocated_amount: roundMoney(Math.min(nextAmount, billDue)) }]
            : [],
        };
      }
      return { ...f, amount: nextAmount };
    });
  }

  function chooseMode(mode: PaymentMode) {
    setForm((f) => {
      // The owner's own pick of account stays, unless it is not a bank and the mode now needs one.
      const currentIsBank = companyAccounts.some((a) => a.id === f.account_id && a.account_type === 'bank');
      const keep = accountTouched.current && (mode === 'cash' || currentIsBank);
      const account = keep ? null : accountForPaymentMode(companyAccounts, mode, lastBankId);
      return { ...f, mode, account_id: account ?? f.account_id };
    });
  }

  function openDateInput() {
    setShowDate(true);
    window.setTimeout(() => {
      const input = document.getElementById('rcpt-date') as HTMLInputElement | null;
      if (!input) return;
      input.focus({ preventScroll: true });
      input.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
      try {
        input.showPicker?.();
      } catch {
        /* showPicker needs a user gesture in some browsers; the focused field is enough */
      }
    }, 0);
  }

  async function handleSheetSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submittingRef.current || invoiceId === undefined) return;
    setFormError('');
    // Never saved without the bill: wait for what is due on it.
    if (billDue === undefined) return;
    const amount = roundMoney(form.amount);
    const amountProblem = amountError(amount, amountText, currencyCode);
    if (amountProblem) {
      setAmountErrorText(amountProblem);
      window.setTimeout(() => revealFieldError('rcpt-amount'), 0);
      return;
    }
    // Never saved unallocated: with no allocation at all, the payment goes to this bill.
    // (If the owner allocated it to other bills under More details, that choice stays.)
    const allocations = (form.invoice_allocations ?? []).map((a) => ({ ...a, allocated_amount: roundMoney(a.allocated_amount) }));
    if (allocations.length === 0) {
      allocations.push({ invoice_id: invoiceId, invoice_number: invoiceNumber ?? null, allocated_amount: roundMoney(Math.min(amount, billDue)) });
    }
    const tdsError = validateTdsAllocations(allocations, outstandingInvoices);
    if (tdsError) {
      setFormError(tdsError);
      return;
    }
    submittingRef.current = true;
    setSubmitting(true);
    let saved: Payment;
    try {
      saved = (await api.post<Payment>('/payments/', { ...form, amount, invoice_allocations: allocations })).data;
    } catch (err) {
      const detail = axios.isAxiosError(err) && err.response ? getApiErrorMessage(err, '') : '';
      setFormError(detail ? `Could not save the payment. ${detail}` : SAVE_FAILED);
      submittingRef.current = false;
      setSubmitting(false);
      return;
    }
    rememberPaymentMode(companyId, form.mode ?? '');
    if (form.mode && form.mode !== 'cash' && companyAccounts.some((a) => a.id === form.account_id && a.account_type === 'bank')) {
      rememberPaymentBank(companyId, form.account_id ?? null);
    }
    // What is left: from the bill as it stands now, else worked out from the saved payment.
    let stillDue: number;
    let label = billLabel;
    try {
      const fresh = await fetchInvoiceById(invoiceId);
      stillDue = fresh.remaining_amount;
      label = fresh.invoice_number || label;
    } catch {
      const savedOnBill = saved.invoice_allocations?.find((allocation) => allocation.invoice_id === invoiceId);
      stillDue = stillDueAfter(billDue ?? 0, savedOnBill?.allocated_amount ?? 0, savedOnBill?.tds_amount ?? 0);
    }
    const warningMsg = saved.warnings?.includes('invoice_date_outside_fy') && activeFY
      ? ` ⚠️ This date is outside the active financial year (${activeFY.label}). The payment was still recorded.`
      : '';
    submittingRef.current = false;
    setSubmitting(false);
    onSuccess(paymentReceivedMessage(saved.amount, ledgerName, label, stillDue, currencyCode, billDue) + warningMsg);
    onClose();
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const problems = paymentFieldProblems({ amount: form.amount, date: form.date ?? '', voucherType: 'receipt' });
    const firstId = firstProblemField(problems, { amount: 'rcpt-amount', date: 'rcpt-date' });
    if (firstId) {
      setFullProblems(problems);
      window.setTimeout(() => revealFieldError(firstId), 0);
      return;
    }
    const tdsError = validateTdsAllocations(form.invoice_allocations, outstandingInvoices);
    if (tdsError) {
      onError(tdsError);
      return;
    }
    try {
      setSubmitting(true);
      const res = await api.post<Payment>('/payments/', form);
      const warningMsg = res.data.warnings?.includes('invoice_date_outside_fy') && activeFY
        ? ` ⚠️ This date is outside the active financial year (${activeFY.label}). The receipt was still recorded.`
        : '';
      onSuccess(`Receipt recorded against ${ledgerName}` + warningMsg);
      onClose();
    } catch (err) {
      onError(getApiErrorMessage(err, 'Unable to record receipt'));
    } finally {
      setSubmitting(false);
    }
  }

  const allocatedTotal = sumAllocatedAmount(form.invoice_allocations);
  const remainingUnallocated = remainingAmount(form.amount, allocatedTotal);
  const tdsTotal = totalTds(form.invoice_allocations);
  const filteredInvoices = searchQuery.trim()
    ? outstandingInvoices.filter((inv) =>
        (inv.invoice_number ?? '').toLowerCase().includes(searchQuery.trim().toLowerCase())
      )
    : outstandingInvoices;

  // Invoice allocation: the whole form shows it; the bill sheet keeps it behind "Settle other bills".
  const allocationSection = (
    <div className="summary-box stack" style={{ gap: '12px' }}>
      <div className="panel__header" style={{ marginBottom: 0 }}>
        <div>
          <p className="eyebrow">Invoice Allocation</p>
          <h3 className="nav-panel__title" style={{ margin: 0 }}>Allocate against invoices</h3>
        </div>
        <button
          type="button"
          className="button button--secondary button--small"
          onClick={() => { followAmount.current = false; setForm((f) => ({ ...f, invoice_allocations: buildSuggestedAllocations(outstandingInvoices) })); }}
          disabled={loadingOutstanding || outstandingInvoices.length === 0 || form.amount <= 0}
        >
          Auto Select Oldest
        </button>
      </div>

      {isAmountOutOfRange(form.amount) ? null : (
        <p className="muted-text" style={{ margin: 0 }}>
          Allocated {formatCurrency(allocatedTotal, currencyCode)}
          {' · '}
          {remainingUnallocated >= 0
            ? `Unallocated ${formatCurrency(remainingUnallocated, currencyCode)}`
            : `Over-allocated by ${formatCurrency(Math.abs(remainingUnallocated), currencyCode)}`}
          {tdsTotal > 0 ? ` · TDS ${formatCurrency(tdsTotal, currencyCode)}` : ''}
        </p>
      )}

      {!loadingOutstanding && outstandingInvoices.length > 0 ? (
        <input
          type="search"
          className="input"
          placeholder="Search by invoice number…"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          aria-label="Search invoices by number"
        />
      ) : null}

      {loadingOutstanding ? <EmptyState message="Loading invoice options..." /> : null}
      {!loadingOutstanding && outstandingInvoices.length === 0 ? (
        <EmptyState message="No outstanding invoices are available for this ledger." />
      ) : null}
      {!loadingOutstanding && outstandingInvoices.length > 0 && filteredInvoices.length === 0 ? (
        <p className="muted-text" style={{ margin: 0 }}>No invoices match your search.</p>
      ) : null}

      {!loadingOutstanding && filteredInvoices.length > 0 ? (
        <div className="stack" style={{ gap: '10px', maxHeight: '320px', overflowY: 'auto', paddingRight: '4px' }}>
          {filteredInvoices.map((invoice) => {
            const existingAllocation = (form.invoice_allocations ?? []).find(
              (allocation) => allocation.invoice_id === invoice.id
            );
            const isSelected = Boolean(existingAllocation);

            return (
              <div key={invoice.id} className="summary-box" style={{ padding: '14px' }}>
                <div style={{ display: 'grid', gap: '10px' }}>
                  <label style={{ display: 'flex', alignItems: 'flex-start', gap: '10px', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={(event) => {
                        followAmount.current = false;
                        if (!event.target.checked) {
                          setForm((f) => ({ ...f, invoice_allocations: removeAllocation(f.invoice_allocations, invoice.id) }));
                          return;
                        }
                        const defaultAmount = invoice.suggested_allocation_amount || invoice.remaining_amount;
                        setForm((f) => ({ ...f, invoice_allocations: upsertAllocation(f.invoice_allocations, invoice, defaultAmount) }));
                      }}
                    />
                    <div style={{ display: 'grid', gap: '4px', flex: 1 }}>
                      <strong>{invoice.invoice_number || `#${invoice.id}`}</strong>
                      <span className="table-subtext">
                        Invoice {formatInvoiceDateLabel(invoice.invoice_date)}
                        {' · '}
                        Due {formatInvoiceDateLabel(invoice.due_date)}
                        {' · '}
                        Remaining {formatCurrency(invoice.remaining_amount, currencyCode)}
                      </span>
                      <span className="table-subtext">
                        Status {invoice.payment_status}
                        {typeof invoice.due_in_days === 'number' ? ` · ${dueBadgeLabel(invoice.due_in_days)}` : ''}
                      </span>
                    </div>
                  </label>

                  {isSelected ? (
                    <div className="field" style={{ marginLeft: '28px' }}>
                      <label htmlFor={`rcpt-allocation-${invoice.id}`}>Allocated amount</label>
                      <input
                        id={`rcpt-allocation-${invoice.id}`}
                        className="input"
                        type="number"
                        min={Number(existingAllocation?.tds_amount || 0) > 0 ? '0' : '0.01'}
                        step="0.01"
                        value={existingAllocation?.allocated_amount || ''}
                        onChange={(event) => {
                          followAmount.current = false;
                          const nextAmount = parseFloat(event.target.value) || 0;
                          setForm((f) => ({ ...f, invoice_allocations: upsertAllocation(f.invoice_allocations, invoice, nextAmount) }));
                        }}
                      />
                    </div>
                  ) : null}
                  {existingAllocation ? (
                    <TdsAllocationFields
                      allocation={existingAllocation}
                      invoice={invoice}
                      paymentDate={form.date}
                      currencyCode={currencyCode}
                      idPrefix={`rcpt-${invoice.id}`}
                      onChange={(patch) => {
                        followAmount.current = false;
                        setForm((f) => ({
                          ...f,
                          invoice_allocations: (f.invoice_allocations ?? []).map((allocation) =>
                            allocation.invoice_id === invoice.id ? { ...allocation, ...patch } : allocation,
                          ),
                        }));
                      }}
                    />
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );

  if (isSheet) {
    const billAllocation = (form.invoice_allocations ?? []).find((allocation) => allocation.invoice_id === invoiceId);
    const stillDue = billDue === undefined
      ? null
      : stillDueAfter(billDue, billAllocation?.allocated_amount ?? 0, billAllocation?.tds_amount ?? 0);
    const overpaid = billDue === undefined ? null : overpaymentSentence(form.amount, billDue, ledgerName, currencyCode);
    const billUnknown = billDue === undefined;
    const bankPickShown = form.mode !== 'cash' && !!form.mode
      && companyAccounts.filter((a) => a.account_type === 'bank').length >= 2;
    const dateFieldShown = showDetails || showDate;
    const amountDescribedBy = [amountErrorText ? 'rcpt-amount-error' : '', billDue !== undefined ? 'rcpt-amount-hint' : '']
      .filter(Boolean).join(' ') || undefined;

    return (
      <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="rcpt-title" onClick={closeUnlessSaving}>
        <div
          ref={panelRef}
          tabIndex={-1}
          className="modal-panel modal-panel--payment-sheet"
          onClick={(e) => e.stopPropagation()}
          style={{ outline: 'none' }}
        >
          <div className="panel stack">
            <div className="panel__header">
              <div>
                <h2 className="nav-panel__title" id="rcpt-title">Payment received</h2>
                <div className="table-subtext">
                  {ledgerName}
                  {billLabel ? <> · <span style={{ whiteSpace: 'nowrap' }}>{billLabel}</span></> : null}
                </div>
              </div>
              <ModalCloseButton onClick={closeUnlessSaving} label="Close payment received" disabled={submitting} />
            </div>
            <form onSubmit={(e) => void handleSheetSubmit(e)} className="stack" noValidate>
              <div className="field">
                <label htmlFor="rcpt-amount">Amount received</label>
                <input
                  ref={amountInputRef}
                  id="rcpt-amount"
                  className="input"
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  value={amountText}
                  aria-invalid={amountErrorText ? true : undefined}
                  aria-describedby={amountDescribedBy}
                  onChange={(e) => {
                    amountTouched.current = true;
                    const nextAmount = parseAmount(e.target.value);
                    setAmountText(e.target.value);
                    if (amountError(nextAmount, e.target.value, currencyCode) === null) setAmountErrorText('');
                    changeAmount(nextAmount);
                  }}
                  onBlur={() => {
                    // Show the number that will be saved: 100.456 reads 100.46.
                    if (form.amount > 0) setAmountText(String(form.amount));
                  }}
                />
                {amountErrorText ? (
                  <span className="field-error field-error--block" id="rcpt-amount-error" role="alert">{amountErrorText}</span>
                ) : null}
                {overpaid ? <p className="field-warning">{overpaid}</p> : null}
                {billDue !== undefined ? (
                  <small className="field-hint" id="rcpt-amount-hint">{amountHint(form.amount, billDue, currencyCode)}</small>
                ) : null}
              </div>

              <div className="field" role="group" aria-labelledby="rcpt-mode-label">
                <span id="rcpt-mode-label" style={{ fontSize: '0.92rem', fontWeight: 700 }}>How did they pay?</span>
                <div className="chip-row">
                  {PAYMENT_MODES.map((mode) => {
                    const on = form.mode === mode.value;
                    return (
                      <button
                        key={mode.value}
                        type="button"
                        className={`scope-preset scope-preset--tap${on ? ' scope-preset--on' : ''}`}
                        aria-pressed={on}
                        onClick={() => chooseMode(mode.value)}
                      >
                        {mode.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <PaymentModeAccount
                mode={form.mode ?? ''}
                accounts={companyAccounts}
                accountsLoaded={accountsLoaded}
                value={form.account_id ?? null}
                onChange={(accountId) => {
                  accountTouched.current = true;
                  setForm((f) => ({ ...f, account_id: accountId }));
                }}
              />

              <div>
                <p className="field-hint" style={{ margin: 0 }}>
                  {paymentDateLabel(form.date ?? '')} ·{' '}
                  <button type="button" className="link-button link-button--tap" onClick={openDateInput}>Change date</button>
                </p>
                {dateFieldShown ? null : <FYDateWarning date={form.date} outcome="The payment will still be recorded." />}
              </div>

              {showDetails && !bankPickShown ? (
                <div className="field">
                  <label htmlFor="rcpt-account">Money went to</label>
                  <select
                    id="rcpt-account"
                    className="input"
                    value={form.account_id ?? ''}
                    onChange={(e) => {
                      accountTouched.current = true;
                      setForm((f) => ({ ...f, account_id: e.target.value ? Number(e.target.value) : null }));
                    }}
                  >
                    <option value="">Unallocated</option>
                    {companyAccounts.map((account) => (
                      <option key={account.id} value={account.id}>
                        {account.display_name} ({account.account_type})
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}
              {dateFieldShown ? (
                <div className="field">
                  <label htmlFor="rcpt-date">Date</label>
                  <input
                    id="rcpt-date"
                    className="input"
                    type="datetime-local"
                    max={endOfIndiaTodayInput()}
                    value={form.date}
                    onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))}
                  />
                  <FYDateWarning date={form.date} outcome="The payment will still be recorded." />
                </div>
              ) : null}
              {showDetails ? (
                <>
                  <div className="field">
                    <label htmlFor="rcpt-ref">Reference (optional)</label>
                    <input
                      id="rcpt-ref"
                      className="input"
                      type="text"
                      placeholder="Cheque no, UPI ref..."
                      value={form.reference}
                      onChange={(e) => setForm((f) => ({ ...f, reference: e.target.value }))}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="rcpt-notes">Note (optional)</label>
                    <input
                      id="rcpt-notes"
                      className="input"
                      type="text"
                      value={form.notes}
                      onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                    />
                  </div>
                  {showOtherBills ? allocationSection : (
                    <button
                      type="button"
                      className="link-button link-button--tap"
                      style={{ justifySelf: 'start' }}
                      onClick={() => setShowOtherBills(true)}
                    >
                      Settle other bills of this customer
                    </button>
                  )}
                </>
              ) : null}

              <p className="field-hint field-hint--live" aria-live="polite" style={{ margin: 0 }}>
                {stillDue !== null && form.amount > 0 ? stillDueSentence(stillDue, currencyCode) : ''}
              </p>

              {formError ? <p className="form-error" role="alert">{formError}</p> : null}
              {billUnknown && outstandingLoaded ? (
                <p className="form-error" role="alert">Could not find this bill. Close this and try again.</p>
              ) : null}

              <button
                type="submit"
                className={`button button--primary${submitting ? ' is-busy' : ''}`}
                style={{ minHeight: '48px' }}
                disabled={submitting || billUnknown}
                aria-busy={submitting || undefined}
              >
                {submitting ? 'Saving…' : billUnknown && slowLoad ? 'Loading bill…' : 'Save payment'}
              </button>

              {showDetails ? null : (
                <button
                  type="button"
                  className="link-button link-button--tap"
                  style={{ justifySelf: 'center', justifyContent: 'center', textAlign: 'center' }}
                  onClick={() => setShowDetails(true)}
                >
                  More details: account, reference, note, other bills
                </button>
              )}
            </form>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="modal-overlay" role="dialog" aria-modal="true" onClick={onClose}>
      <div
        ref={panelRef}
        tabIndex={-1}
        className="modal-panel"
        onClick={(e) => e.stopPropagation()}
        style={{ outline: 'none' }}
      >
        <div className="panel stack">
          <div className="panel__header">
            <div>
              <p className="eyebrow">Receipt</p>
              <h2 className="nav-panel__title">Record Receipt — {ledgerName}</h2>
            </div>
            <ModalCloseButton onClick={onClose} label="Close record receipt" />
          </div>
          <form onSubmit={(e) => void handleSubmit(e)} className="stack" noValidate>
            <div className="field">
              <label htmlFor="rcpt-amount">Amount *</label>
              <input
                ref={amountInputRef}
                id="rcpt-amount"
                className="input"
                type="number"
                min="0.01"
                step="0.01"
                value={form.amount || ''}
                onChange={(e) => {
                  setForm((f) => ({ ...f, amount: parseFloat(e.target.value) || 0 }));
                  setFullProblems((p) => ({ ...p, amount: undefined }));
                }}
                onBlur={() => setFullProblems((p) => ({ ...p, amount: paymentAmountProblem(form.amount) }))}
                aria-invalid={fullProblems.amount ? true : undefined}
                aria-describedby={fullProblems.amount ? 'rcpt-amount-error' : undefined}
              />
              {fullProblems.amount ? (
                <small id="rcpt-amount-error" className="field-error" role="alert">{fullProblems.amount}</small>
              ) : null}
            </div>
            <div className="field">
              <label htmlFor="rcpt-account">Account</label>
              <select
                id="rcpt-account"
                className="input"
                value={form.account_id ?? ''}
                onChange={(e) => setForm((f) => ({ ...f, account_id: e.target.value ? Number(e.target.value) : null }))}
              >
                <option value="">Unallocated</option>
                {companyAccounts.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.display_name} ({account.account_type})
                  </option>
                ))}
              </select>
            </div>
            <PaymentDateField
              id="rcpt-date"
              type="datetime-local"
              value={form.date ?? ''}
              error={fullProblems.date}
              onChange={(date) => {
                setForm((f) => ({ ...f, date }));
                setFullProblems((p) => ({ ...p, date: undefined }));
              }}
            >
              <FYDateWarning date={form.date} outcome="The receipt will still be recorded." />
            </PaymentDateField>
            <div className="field">
              <label htmlFor="rcpt-mode">Mode</label>
              <select
                id="rcpt-mode"
                className="input"
                value={form.mode}
                onChange={(e) => setForm((f) => ({ ...f, mode: e.target.value }))}
              >
                <option value="">Select mode</option>
                <option value="cash">Cash</option>
                <option value="bank">Bank Transfer</option>
                <option value="upi">UPI</option>
                <option value="cheque">Cheque</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="rcpt-ref">Reference (optional)</label>
              <input
                id="rcpt-ref"
                className="input"
                type="text"
                placeholder="Cheque no, txn ID..."
                value={form.reference}
                onChange={(e) => setForm((f) => ({ ...f, reference: e.target.value }))}
              />
            </div>
            <div className="field">
              <label htmlFor="rcpt-notes">Notes (optional)</label>
              <input
                id="rcpt-notes"
                className="input"
                type="text"
                value={form.notes}
                onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
              />
            </div>

            {allocationSection}

            <button type="submit" className="button button--primary" disabled={submitting} title="Save receipt" aria-label="Save receipt">
              {submitting ? 'Saving...' : 'Save Receipt'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
