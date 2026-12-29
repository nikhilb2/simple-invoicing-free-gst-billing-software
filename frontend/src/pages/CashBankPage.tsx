import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import api, { getApiErrorMessage } from '../api/client';
import { fetchAllLedgers } from '../api/lookups';
import ModalCloseButton from '../components/ModalCloseButton';
import FirstBillEmptyState from '../components/FirstBillEmptyState';
import { useCompanyHasInvoice } from '../features/firstInvoiceTour/useCompanyHasInvoice';
import { isFirstRun } from '../utils/getStarted';
import { showFirstBillAboveFilters } from '../utils/firstBillBlock';
import StatusToasts from '../components/StatusToasts';
import { LoadFailed, LoadFailedPanel } from '../components/LoadFailed';
import { useLoadStatus } from '../hooks/useLoadStatus';
import { loadView } from '../utils/loadStatus';
import ScopeBar, { Metric } from '../components/ScopeBar';
import DateRangePresets from '../components/DateRangePresets';
import type { CompanyAccount, CompanyProfile, Ledger, Payment, PaymentCreate, PaymentUpdate } from '../types/api';
import formatCurrency, { formatDate, plural } from '../utils/formatting';
import { toIsoDate } from '../utils/dateRanges';
import { buildCashBankEditPayload, groupCashBankAccounts, inRegisterPeriod, openingBalanceAt } from '../utils/cashBank';
import { useAuth } from '../context/AuthContext';
import { paymentChangePermission } from '../utils/authRole';
import { useFY } from '../context/FYContext';
import { useDialogFocus } from '../hooks/useDialogFocus';
import { useEscapeClose } from '../hooks/useEscapeClose';
import { deepLinkClass, numericParam, useDeepLinkScroll } from '../utils/deepLink';
import { defaultPaymentDateInput, firstProblemField, paymentAmountProblem, paymentFieldProblems, type PaymentFieldProblems } from '../utils/paymentDate';
import { PaymentAmountField, PaymentDateField } from '../components/PaymentFields';
import { revealFieldError } from './catalogue/productFormRules';

function defaultDateRange() {
  const today = new Date();
  const firstDay = new Date(today.getFullYear(), today.getMonth(), 1);

  return {
    fromDate: toIsoDate(firstDay),
    toDate: toIsoDate(today),
  };
}

export default function CashBankPage() {
  const navigate = useNavigate();
  const { isAdmin, companyRole, userRole, profileLoaded } = useAuth();
  const paymentPermission = paymentChangePermission(companyRole, userRole, profileLoaded);
  const { activeFY } = useFY();
  const [period, setPeriod] = useState(() => ({
    fromDate: activeFY?.start_date ?? defaultDateRange().fromDate,
    toDate: activeFY?.end_date ?? defaultDateRange().toDate,
  }));
  const [company, setCompany] = useState<CompanyProfile | null>(null);
  const [accounts, setAccounts] = useState<CompanyAccount[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [ledgers, setLedgers] = useState<Ledger[]>([]);
  const [selectedAccountId, setSelectedAccountId] = useState<string>('');
  const load = useLoadStatus();
  /* `failed` is apart from `error`, which a person can dismiss, so a dismissed toast never
     turns a failed load into "no entries" (#1777, #1778). */
  const { loading, failed: loadFailed, firstLoadFailed, reason } = loadView(load.state);
  const { start, succeed, fail } = load;
  // The newest request wins: a slow answer to an older period never overwrites a newer one.
  const latestRequest = useRef(0);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const companyHasInvoice = useCompanyHasInvoice();
  /* Citation deep link: /cash-bank?payment_id=12. The register only ever shows
     one account over one period, so landing on the record means moving both —
     otherwise the URL opens a page that demonstrably does not contain the
     payment it names. */
  const [searchParams] = useSearchParams();
  const deepLinkPaymentId = numericParam(searchParams, 'payment_id');
  const [highlightPaymentId, setHighlightPaymentId] = useState<number | null>(null);
  /* Pinned from the first render rather than once the payment arrives: the
     account and financial-year defaults below both fire on mount and would
     otherwise win the race and move the register straight back off it. */
  const [deepLinkPinned, setDeepLinkPinned] = useState(() => deepLinkPaymentId !== null);

  const [showEntryModal, setShowEntryModal] = useState(false);

  const entryPanelRef = useRef<HTMLDivElement | null>(null);
  useDialogFocus(entryPanelRef, { active: showEntryModal });
  useEscapeClose(useCallback(() => setShowEntryModal(false), []));
  const [entrySubmitting, setEntrySubmitting] = useState(false);
  const [editingEntry, setEditingEntry] = useState<null | {
    id: number;
    voucher_type: 'receipt' | 'payment';
    amount: number;
    date: string;
    notes: string;
    ledger_id: number | null;
    reference: string | null;
    mode: string | null;
  }>(null);

  const [entryForm, setEntryForm] = useState({
    entryType: 'debit' as 'debit' | 'credit',
    amount: 0,
    date: defaultPaymentDateInput('date'),
    description: '',
  });
  // Amount and Date problems found on save, shown under the fields (#1809); a field's clears when it changes.
  const [entryProblems, setEntryProblems] = useState<PaymentFieldProblems>({});

  const activeCurrencyCode = company?.currency_code || 'INR';

  // Open on the first active account once, when the accounts first arrive
  // (#1321: a turned-off account stays viewable, but the page never opens on
  // one; with no active account it opens on Unallocated). Not on every empty
  // selection: "Unallocated" is also the empty value, and re-picking then
  // made the Unallocated view impossible to open once any account existed.
  const initialAccountPicked = useRef(false);
  useEffect(() => {
    if (initialAccountPicked.current || accounts.length === 0) return;
    initialAccountPicked.current = true;
    if (deepLinkPinned || selectedAccountId !== '') return;
    const firstActive = accounts.find((account) => account.is_active);
    if (firstActive) setSelectedAccountId(String(firstActive.id));
  }, [accounts, deepLinkPinned, selectedAccountId]);

  // `afterSave` is the read that follows an entry or an activation that worked: the rows stay
  // while it runs, and if only it fails, the toast says the change is saved (#1778).
  const loadData = useCallback(async (afterSave = false) => {
    const request = ++latestRequest.current;
    try {
      start(afterSave);
      setError('');

      const [accountsResponse, paymentsResponse, ledgersResponse, companyResponse] = await Promise.all([
        api.get<CompanyAccount[]>('/company-accounts/', { params: { include_inactive: true } }),
        api.get<Payment[]>('/payments/'),
        fetchAllLedgers(),
        api.get<CompanyProfile>('/company/'),
      ]);

      if (request !== latestRequest.current) return;
      setAccounts(accountsResponse.data);
      setPayments(paymentsResponse.data);
      setLedgers(ledgersResponse);
      setCompany(companyResponse.data);
      succeed();
    } catch (err) {
      if (request !== latestRequest.current) return;
      // The first load shows only the message, so no toast.
      setError(fail(err, 'Unable to load cash & bank register', afterSave) ?? '');
      if (!afterSave) setPayments([]);
    }
  }, [start, succeed, fail]);

  useEffect(() => {
    void loadData();
  }, [period.fromDate, period.toDate, loadData]);

  useEffect(() => {
    if (deepLinkPinned) return;
    setPeriod({
      fromDate: activeFY?.start_date ?? defaultDateRange().fromDate,
      toDate: activeFY?.end_date ?? defaultDateRange().toDate,
    });
  }, [activeFY, deepLinkPinned]);

  useEffect(() => {
    if (deepLinkPaymentId === null) return undefined;
    let cancelled = false;

    (async () => {
      try {
        const { data } = await api.get<Payment>(`/payments/${deepLinkPaymentId}`);
        if (cancelled) return;
        const day = String(data.date).slice(0, 10);
        setSelectedAccountId(data.account_id != null ? String(data.account_id) : '');
        // Widened, not replaced: a citation should not silently throw away the
        // rest of the period the register was showing.
        setPeriod((current) => ({
          fromDate: day < current.fromDate ? day : current.fromDate,
          toDate: day > current.toDate ? day : current.toDate,
        }));
        setHighlightPaymentId(data.id);
      } catch (err) {
        if (cancelled) return;
        // Hand the register back its own defaults; the page still works.
        setDeepLinkPinned(false);
        setError(getApiErrorMessage(err, 'Unable to open payment'));
      }
    })();

    return () => { cancelled = true; };
  }, [deepLinkPaymentId]);

  useDeepLinkScroll(
    highlightPaymentId === null ? null : `payment-row-${highlightPaymentId}`,
    !loading,
  );

  const selectedAccount = useMemo(() => (
    selectedAccountId ? accounts.find((account) => account.id === Number(selectedAccountId)) ?? null : null
  ), [accounts, selectedAccountId]);

  const groupedAccounts = useMemo(() => groupCashBankAccounts(accounts), [accounts]);
  const selectedAccountInactive = selectedAccount !== null && !selectedAccount.is_active;
  const [activatingAccount, setActivatingAccount] = useState(false);

  async function handleActivateSelectedAccount() {
    if (!selectedAccount || activatingAccount) return;
    try {
      setActivatingAccount(true);
      setError('');
      await api.put<CompanyAccount>(`/company-accounts/${selectedAccount.id}`, { is_active: true });
      setSuccess('Account activated.');
      await loadData(true);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Unable to activate account'));
    } finally {
      setActivatingAccount(false);
    }
  }

  const ledgerNameById = useMemo(() => {
    return new Map(ledgers.map((ledger) => [ledger.id, ledger.name]));
  }, [ledgers]);

  const accountEntries = useMemo(() => {
    return payments
      .filter((payment) => payment.voucher_type === 'receipt' || payment.voucher_type === 'payment')
      .filter(inRegisterPeriod(period.fromDate, period.toDate))
      .filter((payment) => {
        if (selectedAccountId === '') {
          return payment.account_id == null;
        }

        return payment.account_id === Number(selectedAccountId);
      })
      .map((payment) => ({
        id: payment.id,
        voucherType: payment.voucher_type,
        date: payment.date,
        voucherLabel: `${payment.voucher_type === 'receipt' ? 'Receipt' : 'Payment'}${payment.payment_number ? ` ${payment.payment_number}` : ''}`,
        ledgerName: payment.ledger_id != null ? (ledgerNameById.get(payment.ledger_id) || 'Unknown ledger') : 'Account entry',
        particulars: `${payment.voucher_type === 'receipt' ? 'Receipt' : 'Payment'}${payment.mode ? ` (${payment.mode})` : ''}`,
        description: payment.notes || '',
        debit: payment.voucher_type === 'payment' ? payment.amount : 0,
        credit: payment.voucher_type === 'receipt' ? payment.amount : 0,
      }));
  }, [payments, selectedAccountId, ledgerNameById, period.fromDate, period.toDate]);

  function resetEntryForm() {
    setEntryForm({
      entryType: 'debit',
      amount: 0,
      date: defaultPaymentDateInput('date'),
      description: '',
    });
    setEntryProblems({});
  }

  function openCreateEntryModal() {
    resetEntryForm();
    setEditingEntry(null);
    setShowEntryModal(true);
  }

  function openEditEntryModal(entryId: number) {
    const payment = payments.find((item) => item.id === entryId);
    if (!payment) {
      setError('Entry not found');
      return;
    }

    setEditingEntry({
      id: payment.id,
      voucher_type: payment.voucher_type === 'payment' ? 'payment' : 'receipt',
      amount: Number(payment.amount),
      date: payment.date,
      notes: payment.notes || '',
      ledger_id: payment.ledger_id ?? null,
      reference: payment.reference ?? null,
      mode: payment.mode ?? null,
    });

    setEntryForm({
      entryType: payment.voucher_type === 'payment' ? 'debit' : 'credit',
      amount: Number(payment.amount),
      date: payment.date.slice(0, 10),
      description: payment.notes || '',
    });
    setEntryProblems({});
    setShowEntryModal(true);
  }

  async function handleSubmitEntry(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // Editing works in the Unallocated view too (the entry stays unallocated);
    // only a new entry needs an account to go in.
    if (!editingEntry && !selectedAccount) {
      setError('Select an account to add entry');
      return;
    }
    const problems = paymentFieldProblems({
      amount: entryForm.amount,
      date: entryForm.date,
      voucherType: entryForm.entryType === 'debit' ? 'payment' : 'receipt',
      plainDateWording: true,
      // The server only checks a date that was changed: an old entry saves with its date as it is.
      storedDate: editingEntry?.date,
    });
    const firstId = firstProblemField(problems, { amount: 'entry-amount', date: 'entry-date' });
    if (firstId) {
      setEntryProblems(problems);
      window.setTimeout(() => revealFieldError(firstId), 0);
      return;
    }

    const voucherType = entryForm.entryType === 'debit' ? 'payment' : 'receipt';
    const isoDate = `${entryForm.date}T00:00:00`;

    try {
      setEntrySubmitting(true);
      setError('');

      if (editingEntry) {
        const payload: PaymentUpdate = buildCashBankEditPayload(
          editingEntry,
          selectedAccount,
          entryForm,
        );
        await api.put<Payment>(`/payments/${editingEntry.id}`, payload);
        setSuccess('Entry updated');
      } else if (selectedAccount) {
        const payload: PaymentCreate = {
          ledger_id: null,
          voucher_type: voucherType,
          amount: entryForm.amount,
          account_id: selectedAccount.id,
          date: isoDate,
          mode: selectedAccount.account_type,
          notes: entryForm.description.trim() || undefined,
        };
        await api.post<Payment>('/payments/', payload);
        setSuccess('Entry added');
      }

      setShowEntryModal(false);
      setEditingEntry(null);
      resetEntryForm();
      await loadData(true);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Unable to save entry'));
    } finally {
      setEntrySubmitting(false);
    }
  }

  async function handleDeleteEntry(entryId: number) {
    const confirmed = window.confirm('Delete this entry?');
    if (!confirmed) return;

    try {
      setError('');
      await api.delete(`/payments/${entryId}`);
      setSuccess('Entry deleted');
      await loadData(true);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Unable to delete entry'));
    }
  }

  const totals = useMemo(() => {
    const totalDebit = accountEntries.reduce((sum, entry) => sum + entry.debit, 0);
    const totalCredit = accountEntries.reduce((sum, entry) => sum + entry.credit, 0);
    const openingBalance = openingBalanceAt(
      Number(selectedAccount?.opening_balance || 0),
      payments,
      selectedAccountId === '' ? null : Number(selectedAccountId),
      new Date(`${period.fromDate}T00:00:00`).getTime(),
    );
    const availableBalance = openingBalance + totalCredit - totalDebit;

    return {
      totalDebit,
      totalCredit,
      openingBalance,
      availableBalance,
    };
  }, [accountEntries, selectedAccount, selectedAccountId, payments, period.fromDate]);

  // A payment can exist without a bill, so the filters stay. The block shows only once the
  // register has loaded without error and nothing matches the account and period (#1777).
  const showFirstBill = showFirstBillAboveFilters({
    firstRun: isFirstRun(companyHasInvoice),
    loaded: !loading && !loadFailed,
    rowCount: accountEntries.length,
  });

  function retry() {
    void loadData();
  }

  return (
    <div className="page-grid">
      <section className="page-hero">
        <div>
          <p className="eyebrow">Accounting</p>
          <h1 className="page-title">Cash &amp; Bank</h1>
          <p className="section-copy">Track account-wise receipts, payments, and available balance in one register.</p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          {showFirstBill || loadFailed ? null : <div className="status-chip">{plural(accountEntries.length, 'entry', 'entries')}</div>}
          {firstLoadFailed ? null : (
            <button
              type="button"
              className="button button--primary"
              onClick={() => navigate('/cash-bank/accounts')}
              title="Add or manage cash and bank accounts"
              aria-label="Manage Accounts"
            >
              Manage Account
            </button>
          )}
        </div>
      </section>

      {showFirstBill ? (
        <section className="panel">
          <FirstBillEmptyState page="cashBank" onFinish={() => navigate('/invoices')} />
        </section>
      ) : null}

      <StatusToasts
        error={error}
        success={success}
        onClearError={() => setError('')}
        onClearSuccess={() => setSuccess('')}
      />

      {/* The first load failed: the title and the message, nothing to filter, count or add (#1778). */}
      {firstLoadFailed ? <LoadFailedPanel page="cashBank" reason={reason} onRetry={retry} /> : null}

      {firstLoadFailed ? null : (
      <>
      <ScopeBar
        presets={(
          <DateRangePresets
            value={period}
            onChange={setPeriod}
            fy={activeFY}
          />
        )}
        metrics={loadFailed ? null : (
          <>
            <Metric
              label="Available balance"
              value={formatCurrency(totals.availableBalance, activeCurrencyCode)}
              tone="accent"
            />
            <Metric label="Opening balance" value={formatCurrency(totals.openingBalance, activeCurrencyCode)} />
            <Metric label="Debit" value={formatCurrency(totals.totalDebit, activeCurrencyCode)} />
            <Metric label="Credit" value={formatCurrency(totals.totalCredit, activeCurrencyCode)} />
          </>
        )}
      >
        <div className="field">
          <label htmlFor="cash-bank-account">Account</label>
          <select
            id="cash-bank-account"
            className="select"
            value={selectedAccountId}
            onChange={(event) => setSelectedAccountId(event.target.value)}
          >
            <option value="">Unallocated</option>
            {groupedAccounts.active.map((account) => (
              <option key={account.id} value={account.id}>
                {account.display_name} ({account.account_type})
              </option>
            ))}
            {groupedAccounts.inactive.length > 0 ? (
              <optgroup label="Inactive accounts">
                {groupedAccounts.inactive.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.display_name} ({account.account_type}) · inactive
                  </option>
                ))}
              </optgroup>
            ) : null}
          </select>
        </div>

        <div className="field">
          <label htmlFor="cash-bank-from">From</label>
          <input
            id="cash-bank-from"
            className="input"
            type="date"
            value={period.fromDate}
            onChange={(event) => setPeriod((current) => ({ ...current, fromDate: event.target.value }))}
          />
        </div>

        <div className="field">
          <label htmlFor="cash-bank-to">To</label>
          <input
            id="cash-bank-to"
            className="input"
            type="date"
            value={period.toDate}
            onChange={(event) => setPeriod((current) => ({ ...current, toDate: event.target.value }))}
          />
        </div>
      </ScopeBar>

      {selectedAccountInactive ? (
        <div className="field-warning field-warning--action" role="status">
          <p style={{ margin: 0 }}>
            <strong>Inactive.</strong> You can still see its entries here, but you can't add new
            ones or pick it on bills.
          </p>
          {isAdmin ? (
            <button
              type="button"
              className="button button--ghost button--small cash-bank-inactive-note__activate"
              onClick={() => void handleActivateSelectedAccount()}
              disabled={activatingAccount}
            >
              {activatingAccount ? 'Activating...' : 'Activate'}
            </button>
          ) : null}
        </div>
      ) : null}

      <section className="content-grid content-grid--single">
        <article className="panel stack">
          <div className="panel__header">
            <div>
              <p className="eyebrow">Register</p>
              <h2 className="nav-panel__title">
                {selectedAccount ? `${selectedAccount.display_name} entries` : 'Unallocated entries'}
              </h2>
            </div>
            <div style={{ display: 'flex', gap: '8px' }}>
              {selectedAccount && selectedAccount.is_active ? (
                <button
                  type="button"
                  className="button button--primary"
                  onClick={openCreateEntryModal}
                  title="Add debit or credit entry"
                  aria-label="Add debit or credit entry"
                >
                  Add Entry
                </button>
              ) : null}
            </div>
          </div>

          <div className="invoice-list">
            {loading ? <div className="empty-state">Loading account register...</div> : null}
            {loadFailed ? <LoadFailed page="cashBank" reason={reason} onRetry={retry} /> : null}
            {!loading && !loadFailed && accountEntries.length === 0 && !showFirstBill ? (
              <div className="empty-state">No entries found for selected filters.</div>
            ) : null}
            {!loading && !loadFailed
              ? accountEntries.map((entry, idx) => (
                  <div
                    key={`${entry.id}-${idx}`}
                    id={`payment-row-${entry.id}`}
                    className={deepLinkClass(highlightPaymentId === entry.id, 'invoice-row')}
                  >
                    <div className="invoice-row__meta">
                      <strong>{entry.voucherLabel}</strong>
                      <span className="table-subtext">
                        {formatDate(entry.date)} · {entry.ledgerName}
                      </span>
                      <span className="table-subtext">{entry.particulars}</span>
                      {entry.description ? <span className="table-subtext">{entry.description}</span> : null}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                      <span className="invoice-row__price">
                        {entry.debit > 0
                          ? `Dr ${formatCurrency(entry.debit, activeCurrencyCode)}`
                          : `Cr ${formatCurrency(entry.credit, activeCurrencyCode)}`}
                      </span>
                      {paymentPermission === 'allowed' ? (
                        <>
                          <button
                            type="button"
                            className="button button--ghost button--small"
                            onClick={() => openEditEntryModal(entry.id)}
                            title="Edit entry"
                            aria-label="Edit entry"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="button button--ghost button--small"
                            onClick={() => void handleDeleteEntry(entry.id)}
                            title="Delete entry"
                            aria-label="Delete entry"
                          >
                            Delete
                          </button>
                        </>
                      ) : paymentPermission === 'staff' ? (
                        <span className="table-subtext" style={{ maxWidth: '180px', flexShrink: 0 }}>
                          Only an admin or manager can change a payment.
                        </span>
                      ) : null}
                    </div>
                  </div>
                ))
              : null}
          </div>
        </article>
      </section>
      </>
      )}

      {showEntryModal ? (
        <div className="modal-overlay" role="dialog" aria-modal="true" onClick={() => setShowEntryModal(false)}>
          <div ref={entryPanelRef} tabIndex={-1} className="modal-panel" onClick={(e) => e.stopPropagation()} style={{ outline: 'none' }}>
            <div className="panel stack">
              <div className="panel__header">
                <h2 className="nav-panel__title">{editingEntry ? 'Edit entry' : 'Add debit / credit entry'}</h2>
                <ModalCloseButton onClick={() => setShowEntryModal(false)} label="Close entry dialog" />
              </div>

              <form onSubmit={(event) => void handleSubmitEntry(event)} className="stack" noValidate>
                <div className="field">
                  <label htmlFor="entry-type">Type</label>
                  <select
                    id="entry-type"
                    className="input"
                    value={entryForm.entryType}
                    onChange={(event) => setEntryForm((current) => ({
                      ...current,
                      entryType: event.target.value as 'debit' | 'credit',
                    }))}
                  >
                    <option value="debit">Debit (withdrawal / outflow)</option>
                    <option value="credit">Credit (deposit / inflow)</option>
                  </select>
                </div>

                <PaymentAmountField
                  id="entry-amount"
                  value={entryForm.amount}
                  error={entryProblems.amount}
                  onChange={(amount) => {
                    setEntryForm((current) => ({ ...current, amount }));
                    setEntryProblems((p) => ({ ...p, amount: undefined }));
                  }}
                  onBlur={() => setEntryProblems((p) => ({ ...p, amount: paymentAmountProblem(entryForm.amount) }))}
                />

                <PaymentDateField
                  id="entry-date"
                  type="date"
                  value={entryForm.date}
                  error={entryProblems.date}
                  onChange={(date) => {
                    setEntryForm((current) => ({ ...current, date }));
                    setEntryProblems((p) => ({ ...p, date: undefined }));
                  }}
                />

                <div className="field">
                  <label htmlFor="entry-description">Description</label>
                  <input
                    id="entry-description"
                    className="input"
                    type="text"
                    placeholder="e.g. ATM withdrawal, branch cash deposit"
                    value={entryForm.description}
                    onChange={(event) => setEntryForm((current) => ({
                      ...current,
                      description: event.target.value,
                    }))}
                  />
                </div>

                <button
                  type="submit"
                  className="button button--primary"
                  disabled={entrySubmitting}
                  title="Save entry"
                  aria-label="Save entry"
                >
                  {entrySubmitting ? 'Saving...' : 'Save entry'}
                </button>
              </form>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
