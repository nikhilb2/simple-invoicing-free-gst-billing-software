import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import api, { getApiErrorDetails, getApiErrorMessage } from '../api/client';
import StatusToasts from '../components/StatusToasts';
import Gstr1MissingHsnPanel from '../components/Gstr1MissingHsnPanel';
import PaperSizePicker from '../components/PaperSizePicker';
import { usePaperChoice } from '../hooks/usePaperChoice';
import useMediaQuery, { NARROW_QUERY } from '../hooks/useMediaQuery';
import ScopeBar, { Metric } from '../components/ScopeBar';
import DateRangePresets from '../components/DateRangePresets';
import Gstr1HsnSummary from '../components/Gstr1HsnSummary';
import { useFY } from '../context/FYContext';
import type { CompanyProfile, Gstr1Summary, Gstr1ValidationError, Gstr1ValidationResult } from '../types/api';
import formatCurrency, { formatDate } from '../utils/formatting';
import { defaultFilingPeriod } from '../utils/dateRanges';
import { isUsableGstr1Period, readGstr1Params, writeGstr1Params, type Gstr1Step } from '../utils/gstr1Url';
import { zeroRateSalesNote } from '../utils/gstr1Notes';
import { downloadErrorDisplay } from '../utils/gstr1Errors';
import {
  getHttpStatusCode,
  missingHsnExportPanelState,
  groupMissingHsnExportItems,
  hasOtherBlockingGstr1Errors,
  missingHsnExportToast,
  type MissingHsnExportItem,
} from '../utils/gstr1MissingHsn';
import { worksheetPresets } from '../features/gstr3b/period';
import { COMPANY_GSTIN_PATH } from '../utils/companySetup';
import { FirstBillOnlyPage } from '../components/FirstBillEmptyState';
import { useCompanyHasInvoice } from '../features/firstInvoiceTour/useCompanyHasInvoice';
import { isFirstRun } from '../utils/getStarted';

const STEPS: { key: Gstr1Step; label: string }[] = [
  { key: 'select-period', label: 'Period' },
  { key: 'validate', label: 'Validate' },
  { key: 'summary', label: 'Summary' },
];

function Gstr1Hero() {
  return (
    <section className="page-hero">
      <div>
        <p className="eyebrow">GST reports</p>
        <h1 className="page-title">GSTR-1 filing</h1>
        <p className="section-copy">
          Validate a period&apos;s invoices, review the return category by category, and export it for filing.
        </p>
      </div>
      <Link className="button button--ghost button--small" to="/tax-ledger">
        Tax ledger
      </Link>
    </section>
  );
}

/** With no bill there is nothing to validate, so no check runs and no period is offered (#1777). */
export default function Gstr1FilingPage() {
  const navigate = useNavigate();
  if (isFirstRun(useCompanyHasInvoice())) {
    return <FirstBillOnlyPage hero={<Gstr1Hero />} page="gstr1" onFinish={() => navigate('/invoices')} />;
  }
  return <Gstr1Filing />;
}

function Gstr1Filing() {
  const { activeFY } = useFY();
  // The step and the period live in the address (#1602), so browser Back, reload and a
  // shared link return to the same place and check again by themselves.
  const [searchParams, setSearchParams] = useSearchParams();
  const urlParams = useMemo(() => readGstr1Params(searchParams.toString()), [searchParams]);
  const step: Gstr1Step = urlParams.step;

  const [defaultPeriod, setDefaultPeriod] = useState(() => defaultFilingPeriod(activeFY));
  // The dates in the address win over Last month and over the financial-year default.
  const period = urlParams.period ?? defaultPeriod;
  const filingPresets = useMemo(() => worksheetPresets(), []);
  const periodEdited = useRef(urlParams.period !== null);
  const [validation, setValidation] = useState<Gstr1ValidationResult | null>(null);
  const [summary, setSummary] = useState<Gstr1Summary | null>(null);
  const [company, setCompany] = useState<CompanyProfile | null>(null);
  const [loading, setLoading] = useState(step !== 'select-period');
  const [checkFailed, setCheckFailed] = useState(false);
  const [downloading, setDownloading] = useState<'json' | 'csv' | 'pdf' | null>(null);
  const [error, setError] = useState('');
  const [periodError, setPeriodError] = useState('');
  // An export refused for the company GSTIN: shown with a link to fix it, not as a toast.
  const [companyGstinError, setCompanyGstinError] = useState('');
  const [missingHsnItems, setMissingHsnItems] = useState<MissingHsnExportItem[] | null>(null);
  const [missingHsnHasOtherBlockingErrors, setMissingHsnHasOtherBlockingErrors] = useState(false);
  const [showAllMissingHsn, setShowAllMissingHsn] = useState(false);
  const [checkingMissingHsn, setCheckingMissingHsn] = useState(false);
  const [paper, setPaper, requestPaper] = usePaperChoice(true);
  const [success, setSuccess] = useState('');
  const requestId = useRef(0);
  // The address a button just sent the page to: that check shows its toasts. Any other
  // check (opening the page, Back, reload) is silent, because the owner has seen them.
  const manualKey = useRef('');
  const scrollToResults = useRef(false);
  const resultsHeading = useRef<HTMLHeadingElement>(null);

  const activeCurrencyCode = company?.currency_code || 'INR';
  const stepKey = `${step}|${period.fromDate}|${period.toDate}`;
  const previousStepKey = useRef(stepKey);

  const reset = useCallback(() => {
    // Invalidate every pending result, error and finally handler together.
    requestId.current += 1;
    setValidation(null);
    setSummary(null);
    setLoading(false);
    setCheckFailed(false);
    setDownloading(null);
    setError('');
    setCompanyGstinError('');
    setMissingHsnItems(null);
    setMissingHsnHasOtherBlockingErrors(false);
    setShowAllMissingHsn(false);
    setCheckingMissingHsn(false);
    setSuccess('');
  }, []);

  useEffect(() => () => { requestId.current += 1; }, []);

  useEffect(() => {
    api.get<CompanyProfile>('/company/')
      .then((response) => setCompany(response.data))
      .catch(() => setCompany(null));
  }, []);

  useEffect(() => {
    // Financial years can load after someone has already set the dates.
    if (!periodEdited.current) setDefaultPeriod(defaultFilingPeriod(activeFY));
  }, [activeFY]);

  // A return is a statement about one period, so a validation pass or a summary
  // belongs to the period it was run for. Moving the dates has to discard both
  // rather than leave last period's figures on screen under this period's
  // heading. It also goes back to step 1, in place (no new history entry).
  function changePeriod(next: { fromDate: string; toDate: string }) {
    periodEdited.current = true;
    setPeriodError('');
    setDefaultPeriod(next);
    reset();
    setSearchParams(writeGstr1Params(next), { replace: true });
  }

  function goToStep(next: Gstr1Step) {
    if (!isUsableGstr1Period(period)) {
      setPeriodError('Choose a From date on or before the To date.');
      return;
    }
    setPeriodError('');
    manualKey.current = `${next}|${period.fromDate}|${period.toDate}`;
    setSearchParams(writeGstr1Params({ ...period, step: next }));
  }

  function goBack() {
    reset();
    setSearchParams(writeGstr1Params(period));
  }

  const runValidate = useCallback(async (from: string, to: string, quiet: boolean) => {
    const id = ++requestId.current;
    try {
      setLoading(true);
      setError('');
      setCheckFailed(false);
      setCompanyGstinError('');
      setSuccess('');
      setValidation(null);
      setSummary(null);

      const response = await api.get<Gstr1ValidationResult>(
        '/ledgers/tax-ledger/gstr1/validate',
        { params: { from_date: from, to_date: to } },
      );
      if (id !== requestId.current) return;
      if (quiet) scrollToResults.current = true;
      setValidation(response.data);

      if (quiet) return;
      if (response.data.status === 'valid') {
        setSuccess('Validation passed. You can now view the filing summary.');
      } else {
        const periodError = response.data.errors.find((issue) => issue.field === 'Period');
        setError(
          periodError
            ? periodError.message
            : 'Validation found problems in this period. Resolve the issues below before generating GSTR-1.',
        );
      }
    } catch (err) {
      if (id === requestId.current) {
        setCheckFailed(true);
        if (!quiet) setError(getApiErrorMessage(err, 'Unable to validate GSTR-1 data'));
      }
    } finally {
      if (id === requestId.current) {
        setLoading(false);
        manualKey.current = '';
      }
    }
  }, []);

  const runSummary = useCallback(async (from: string, to: string) => {
    const id = ++requestId.current;
    try {
      setLoading(true);
      setError('');
      setCompanyGstinError('');
      setSuccess('');
      setValidation(null);
      setSummary(null);
      const response = await api.get<Gstr1Summary>(
        '/ledgers/tax-ledger/gstr1/summary',
        { params: { from_date: from, to_date: to } },
      );
      if (id !== requestId.current) return;
      setSummary(response.data);
    } catch (err) {
      if (id === requestId.current) {
        setError(getApiErrorMessage(err, 'Unable to load GSTR-1 summary'));
      }
    } finally {
      if (id === requestId.current) {
        setLoading(false);
        manualKey.current = '';
      }
    }
  }, []);

  // The address decides what runs: arriving on step 2 or 3 (a button, Back, reload, a
  // link) asks the server again, so the list is always current. Leaving for step 1
  // drops whatever was loaded.
  useEffect(() => {
    if (previousStepKey.current !== stepKey) {
      previousStepKey.current = stepKey;
      setMissingHsnItems(null);
      setMissingHsnHasOtherBlockingErrors(false);
      setShowAllMissingHsn(false);
      setCheckingMissingHsn(false);
    }
    const [nextStep, from, to] = stepKey.split('|');
    if (nextStep === 'select-period') {
      reset();
      return;
    }
    const quiet = manualKey.current !== stepKey;
    if (nextStep === 'validate') void runValidate(from, to, quiet);
    else void runSummary(from, to);
  }, [stepKey, reset, runValidate, runSummary]);

  // After a check that started by itself, bring the results to the top: on a phone the
  // date bar fills the first screen, so the owner would land with no list in view.
  useEffect(() => {
    if (validation && scrollToResults.current) {
      scrollToResults.current = false;
      resultsHeading.current?.scrollIntoView({ block: 'start' });
    }
  }, [validation]);

  async function handleDownload(format: 'json' | 'csv' | 'pdf') {
    const id = ++requestId.current;
    setMissingHsnItems(null);
    setMissingHsnHasOtherBlockingErrors(false);
    setShowAllMissingHsn(false);
    setCheckingMissingHsn(false);
    try {
      setDownloading(format);
      setError('');
      setCompanyGstinError('');
      const response = await api.get(`/ledgers/tax-ledger/gstr1/export-${format}`, {
        params: { from_date: period.fromDate, to_date: period.toDate, paper: format === 'pdf' ? requestPaper : undefined },
        responseType: 'blob',
      });
      if (id !== requestId.current) return;
      const url = window.URL.createObjectURL(response.data as Blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `gstr1_${period.fromDate}_${period.toDate}.${format}`;
      link.click();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      const details = await getApiErrorDetails(err, `Unable to download GSTR-1 ${format.toUpperCase()}`);
      if (id !== requestId.current) return;

      const shown = downloadErrorDisplay(details);
      setCompanyGstinError(shown.companyGstin);
      if (shown.companyGstin) {
        setError('');
        return;
      }

      if ((format === 'json' || format === 'csv') && getHttpStatusCode(err) === 400) {
        try {
          const validationResponse = await api.get<Gstr1ValidationResult>(
            '/ledgers/tax-ledger/gstr1/validate',
            { params: { from_date: period.fromDate, to_date: period.toDate } },
          );
          if (id !== requestId.current) return;
          const panel = missingHsnExportPanelState(400, validationResponse.data.errors);
          if (panel) {
            setMissingHsnItems(panel.items);
            setMissingHsnHasOtherBlockingErrors(panel.hasOtherBlockingErrors);
            setShowAllMissingHsn(false);
            setError(missingHsnExportToast(panel.items.length));
            return;
          }
        } catch {
          // If Validate is unavailable, preserve the original export refusal.
        }
        if (id !== requestId.current) return;
      }

      setMissingHsnItems(null);
      setMissingHsnHasOtherBlockingErrors(false);
      setShowAllMissingHsn(false);
      setError(shown.toast);
    } finally {
      if (id === requestId.current) setDownloading(null);
    }
  }

  async function handleCheckMissingHsn() {
    const id = ++requestId.current;
    try {
      setCheckingMissingHsn(true);
      setError('');
      setSuccess('');
      const response = await api.get<Gstr1ValidationResult>(
        '/ledgers/tax-ledger/gstr1/validate',
        { params: { from_date: period.fromDate, to_date: period.toDate } },
      );
      if (id !== requestId.current) return;

      const groupedItems = groupMissingHsnExportItems(response.data.errors);
      const otherBlockingErrors = hasOtherBlockingGstr1Errors(response.data.errors);
      if (groupedItems.length > 0) {
        setMissingHsnItems(groupedItems);
        setMissingHsnHasOtherBlockingErrors(otherBlockingErrors);
        setShowAllMissingHsn(false);
        return;
      }

      setMissingHsnItems(null);
      setMissingHsnHasOtherBlockingErrors(false);
      setShowAllMissingHsn(false);
      if (otherBlockingErrors) {
        setError('HSN/SAC codes are done. Other problems still block the export. Press Back and run Validate.');
      } else {
        setSuccess('Every item has an HSN/SAC code. You can export now.');
      }
    } catch {
      if (id === requestId.current) setError('Could not check. Try again.');
    } finally {
      if (id === requestId.current) setCheckingMissingHsn(false);
    }
  }

  return (
    <div className="page-grid">
      <Gstr1Hero />

      <StepRail step={step} />

      <StatusToasts
        error={error}
        success={success}
        onClearError={() => setError('')}
        onClearSuccess={() => setSuccess('')}
      />

      {/* One bar for the whole return: the period it covers, how it validated,
          and whatever the current step lets you do with it. The wizard used to
          restate the period as a panel of its own on step 1 and then hide it
          entirely on steps 2 and 3, so the figures on screen stopped saying
          which months they were for. */}
      <ScopeBar
        presets={<DateRangePresets value={period} onChange={changePeriod} presets={filingPresets} label="Filing period" />}
        metrics={validation ? (
          <>
            <Metric label="Invoices checked" value={validation.total_invoices} />
            <Metric label="Valid" value={validation.valid_invoices} tone="accent" />
            <Metric
              label="With errors"
              value={validation.invalid_invoices}
              tone={validation.invalid_invoices > 0 ? 'danger' : undefined}
            />
          </>
        ) : undefined}
        actions={(
          <>
            {step === 'select-period' ? (
              <>
                <button
                  type="button"
                  className="button button--primary button--small"
                  onClick={() => goToStep('validate')}
                  disabled={loading}
                >
                  {loading ? 'Validating…' : 'Validate & proceed'}
                </button>
                <button
                  type="button"
                  className="button button--ghost button--small"
                  onClick={() => goToStep('summary')}
                  disabled={loading}
                >
                  Skip validation
                </button>
              </>
            ) : null}

            {step === 'validate' ? (
              <>
                <button type="button" className="button button--ghost button--small" onClick={goBack}>
                  Back
                </button>
                {validation?.status === 'valid' ? (
                  <button
                    type="button"
                    className="button button--primary button--small"
                    onClick={() => goToStep('summary')}
                  >
                    View summary
                  </button>
                ) : (
                  <button
                    type="button"
                    className="button button--secondary button--small"
                    onClick={() => { void runValidate(period.fromDate, period.toDate, false); }}
                    disabled={loading}
                  >
                    {loading ? 'Re-checking…' : 'Re-run validation'}
                  </button>
                )}
              </>
            ) : null}

            {step === 'summary' ? (
              <>
                <button type="button" className="button button--ghost button--small" onClick={goBack}>
                  Back
                </button>
                <PaperSizePicker value={paper} onChange={setPaper} reportOnly inline />
                {(['json', 'csv', 'pdf'] as const).map((format) => (
                  <button
                    key={format}
                    type="button"
                    className={`button button--small ${format === 'json' ? 'button--primary' : 'button--secondary'}`}
                    onClick={() => { void handleDownload(format); }}
                    disabled={downloading !== null || !summary}
                  >
                    {downloading === format ? 'Downloading…' : `Export ${format.toUpperCase()}`}
                  </button>
                ))}
              </>
            ) : null}
          </>
        )}
      >
        <div className="field">
          <label htmlFor="gstr1-from">From</label>
          <input
            id="gstr1-from"
            className="input"
            type="date"
            value={period.fromDate}
            aria-invalid={Boolean(periodError)}
            aria-describedby={periodError ? 'gstr1-period-error' : undefined}
            onChange={(e) => changePeriod({ ...period, fromDate: e.target.value })}
          />
        </div>
        <div className="field">
          <label htmlFor="gstr1-to">To</label>
          <input
            id="gstr1-to"
            className="input"
            type="date"
            value={period.toDate}
            aria-invalid={Boolean(periodError)}
            aria-describedby={periodError ? 'gstr1-period-error' : undefined}
            onChange={(e) => changePeriod({ ...period, toDate: e.target.value })}
          />
        </div>
      </ScopeBar>

      {periodError ? <p id="gstr1-period-error" className="form-error" role="alert">{periodError}</p> : null}
      {companyGstinError ? <CompanyGstinCallout message={companyGstinError} /> : null}
      {missingHsnItems ? (
        <Gstr1MissingHsnPanel
          items={missingHsnItems}
          otherBlockingErrors={missingHsnHasOtherBlockingErrors}
          showAll={showAllMissingHsn}
          checking={checkingMissingHsn}
          onToggleShowAll={() => setShowAllMissingHsn((current) => !current)}
          onCheckAgain={() => { void handleCheckMissingHsn(); }}
        />
      ) : null}

      {step === 'select-period' ? (
        <section className="content-grid content-grid--single">
          <article className="panel stack">
            <div className="panel__header">
              <div>
                <p className="eyebrow">Step 1</p>
                <h2 className="nav-panel__title">Choose the filing period</h2>
              </div>
            </div>
            <p className="section-copy">
              Set the period in the bar above, then validate. A return covers one whole month, or one
              whole quarter if you file quarterly. Validation checks every sales invoice
              and note in the period for the fields GSTR-1 requires — a missing or malformed GSTIN,
              a place of supply that does not match the tax charged, an HSN code that is absent
              or not on GST's list.
              Skipping it goes straight to the summary, which is fine for a dry run but will carry
              any of those problems into the export.
            </p>
          </article>
        </section>
      ) : null}

      {step === 'validate' ? (
        <section className="content-grid content-grid--single">
          <article className="panel stack">
            <div className="panel__header">
              <div>
                <p className="eyebrow">Step 2</p>
                <h2 ref={resultsHeading} className="nav-panel__title gstr1-results-title">Validation results</h2>
              </div>
              {validation ? (
                <span
                  className={`status-chip ${
                    validation.status === 'valid' ? 'status-chip--success' : 'status-chip--error'
                  }`}
                >
                  {validation.status === 'valid' ? '✓ Valid' : '✕ Invalid'}
                </span>
              ) : null}
            </div>

            {validation ? (
              <Gstr1ValidationIssues errors={validation.errors} />
            ) : checkFailed ? (
              <p className="form-error" role="alert">
                Could not check your bills. Press Re-run validation to try again.
              </p>
            ) : (
              <div className="empty-state" role="status">
                Checking your bills for {formatDate(period.fromDate)} to {formatDate(period.toDate)}…
              </div>
            )}
          </article>
        </section>
      ) : null}

      {step === 'summary' ? (
        summary ? (
          <Gstr1SummaryView summary={summary} activeCurrencyCode={activeCurrencyCode} />
        ) : (
          <section className="content-grid content-grid--single">
            <article className="panel stack">
              <div className="empty-state">Loading GSTR-1 summary...</div>
            </article>
          </section>
        )
      ) : null}
    </div>
  );
}

/* ────────────────────────────────────────────────────────────────────────
   Validation results
   ──────────────────────────────────────────────────────────────────────── */

/** A company GSTIN problem, with the way to fix it: the same for Validate and for the exports. */
export function CompanyGstinCallout({ message }: { message: string }) {
  return (
    <div className="form-error" role="alert">
      <div>{message}</div>
      <Link to={COMPANY_GSTIN_PATH} className="link-button link-button--tap">
        Open company settings →
      </Link>
    </div>
  );
}

export function partitionGstr1Issues(errors: Gstr1ValidationError[]) {
  const companyIssue = errors.find((issue) => issue.field === 'Company GSTIN' && !issue.invoice_number);
  const rest = errors.filter((issue) => issue !== companyIssue);
  const noGstinIssues: Gstr1ValidationError[] = [];
  const errorProblems: Gstr1ValidationError[] = [];
  const warningProblems: Gstr1ValidationError[] = [];

  for (const issue of rest) {
    if (issue.severity === 'warning' && issue.field === 'GSTIN') {
      noGstinIssues.push(issue);
    } else if (issue.severity === 'error') {
      errorProblems.push(issue);
    } else {
      warningProblems.push(issue);
    }
  }

  noGstinIssues.sort((a, b) =>
    a.invoice_number.localeCompare(b.invoice_number, undefined, { numeric: true }),
  );
  return {
    companyIssue,
    problems: [...errorProblems, ...warningProblems],
    errorCount: errorProblems.length,
    warningCount: warningProblems.length,
    noGstinIssues,
  };
}

function SeverityChip({ severity }: { severity: Gstr1ValidationError['severity'] }) {
  const isError = severity === 'error';
  return (
    <span className={`status-chip ${isError ? 'status-chip--error' : 'status-chip--attention'}`}>
      {isError ? 'Error' : 'Warning'}
    </span>
  );
}

/** The issues a validation pass found. A missing or invalid company GSTIN is
 *  about no one invoice, and the user fixes it in company settings, so it
 *  shows above the table with a link there (#1103) instead of as a table row
 *  whose "Settings" is plain text and, on a phone, cut off. */
export function Gstr1ValidationIssues({ errors }: { errors: Gstr1ValidationError[] }) {
  const narrow = useMediaQuery(NARROW_QUERY);
  const [showNoGstinBills, setShowNoGstinBills] = useState(false);
  const { companyIssue, problems, errorCount, warningCount, noGstinIssues } = partitionGstr1Issues(errors);
  const hasAny = Boolean(companyIssue) || problems.length > 0 || noGstinIssues.length > 0;

  if (!hasAny) {
    return <div className="empty-state">No issues found — this period is ready for filing.</div>;
  }

  return (
    <>
      {companyIssue ? <CompanyGstinCallout message={companyIssue.message} /> : null}

      {problems.length > 0 ? (
        <>
          <div className="gstr1-validation-summary">
            {errorCount > 0 ? (
              <span className="status-chip status-chip--error">
                {errorCount === 1 ? '1 error to fix' : `${errorCount} errors to fix`}
              </span>
            ) : null}
            {warningCount > 0 ? (
              <span className="status-chip status-chip--attention">
                {warningCount === 1 ? '1 warning to check' : `${warningCount} warnings to check`}
              </span>
            ) : null}
          </div>

          {narrow ? (
            <div className="sales-person-cards">
              {problems.map((err, i) => (
                <div key={i} className="sales-person-card">
                  <div className="sales-person-card__top">
                    {err.invoice_number ? (
                      <Link
                        className="button button--ghost button--small"
                        to={`/invoices-view?search=${encodeURIComponent(err.invoice_number)}`}
                      >
                        {err.invoice_number}
                      </Link>
                    ) : (
                      <strong className="sales-person-card__name">{err.field}</strong>
                    )}
                    <SeverityChip severity={err.severity} />
                  </div>
                  {err.invoice_number ? <span className="table-subtext">{err.field}</span> : null}
                  <p className="gstr1-issue-card__message">{err.message}</p>
                </div>
              ))}
            </div>
          ) : (
            <div className="table-wrap">
              <table className="invoice-feed-table">
                <caption className="sr-only">GSTR-1 errors and warnings</caption>
                <thead>
                  <tr>
                    <th scope="col">Invoice #</th>
                    <th scope="col">Field</th>
                    <th scope="col">Issue</th>
                    <th scope="col">Severity</th>
                  </tr>
                </thead>
                <tbody>
                  {problems.map((err, i) => (
                    <tr key={i}>
                      <td className="text-xs">
                        {/* A period problem is about no one document. */}
                        {err.invoice_number ? (
                          <Link
                            className="button button--ghost button--small"
                            to={`/invoices-view?search=${encodeURIComponent(err.invoice_number)}`}
                          >
                            {err.invoice_number}
                          </Link>
                        ) : '—'}
                      </td>
                      <td className="text-xs">{err.field}</td>
                      <td className="text-xs">{err.message}</td>
                      <td>
                        <SeverityChip severity={err.severity} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      ) : !companyIssue && noGstinIssues.length > 0 ? (
        <p className="table-subtext">No problems to fix.</p>
      ) : null}

      {noGstinIssues.length > 0 ? (
        <div className="sales-person-card sales-person-card--total gstr1-no-gstin-box">
          <div className="gstr1-no-gstin-box__header">
            <div className="gstr1-no-gstin-box__copy">
              <strong>
                {noGstinIssues.length === 1
                  ? '1 bill has no customer GSTIN.'
                  : `${noGstinIssues.length} bills have no customer GSTIN.`}
              </strong>
              <span className="table-subtext">
                They are filed as B2C sales. That is fine for walk-in customers.
              </span>
            </div>
            <button
              type="button"
              className="button button--ghost button--small"
              aria-expanded={showNoGstinBills}
              aria-controls="gstr1-no-gstin-bills"
              onClick={() => setShowNoGstinBills((open) => !open)}
            >
              {showNoGstinBills ? 'Hide bills' : 'Show bills'}
            </button>
          </div>
          {showNoGstinBills ? (
            <div id="gstr1-no-gstin-bills" className="gstr1-no-gstin-box__bills">
              {noGstinIssues.map((issue, i) => (
                <Link
                  key={`${issue.invoice_number}-${i}`}
                  className="button button--ghost button--small"
                  to={`/invoices-view?search=${encodeURIComponent(issue.invoice_number)}`}
                >
                  {issue.invoice_number}
                </Link>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </>
  );
}

/* ────────────────────────────────────────────────────────────────────────
   Step rail
   ──────────────────────────────────────────────────────────────────────── */

/** Where you are in a three-step return, and how much of it is behind you. As a
 *  tab inside the tax ledger the wizard had no such marker: each step replaced
 *  the last with no sense of how many were left. */
function StepRail({ step }: { step: Gstr1Step }) {
  const current = STEPS.findIndex((s) => s.key === step);

  return (
    <ol className="step-rail">
      {STEPS.map((entry, index) => (
        <li
          key={entry.key}
          className={`step-rail__item${
            index < current ? ' step-rail__item--done' : index === current ? ' step-rail__item--current' : ''
          }`}
          aria-current={index === current ? 'step' : undefined}
        >
          <span className="step-rail__index">{index < current ? '✓' : index + 1}</span>
          {entry.label}
        </li>
      ))}
    </ol>
  );
}

/* ────────────────────────────────────────────────────────────────────────
   GSTR-1 Summary View
   ──────────────────────────────────────────────────────────────────────── */

/* The six supply categories, in the order the return puts them. Splitting them
   across a "categories" panel and an "adjustments" panel made two columns of
   unequal height where the reader wants one comparable set — and the narrow
   one wrapped "0 invoice(s)" onto two lines at .summary-box's 2rem. */
const CATEGORIES: { key: keyof Pick<Gstr1Summary, 'b2b' | 'b2cl' | 'b2cs' | 'nil_rated' | 'credit_notes' | 'debit_notes'>; label: string }[] = [
  { key: 'b2b', label: 'B2B (with GSTIN)' },
  { key: 'b2cl', label: 'B2CL (large interstate)' },
  { key: 'b2cs', label: 'B2CS (before credit notes)' },
  { key: 'nil_rated', label: 'B2C sales with no tax (in B2CS at rate 0)' },
  { key: 'credit_notes', label: 'Credit notes' },
  { key: 'debit_notes', label: 'Debit notes' },
];

function Gstr1SummaryView({
  summary,
  activeCurrencyCode,
}: {
  summary: Gstr1Summary;
  activeCurrencyCode: string;
}) {
  const docs = summary.doc_summary;
  const zeroRateNote = zeroRateSalesNote(
    summary.zero_rate_invoices ?? 0,
    formatCurrency(summary.zero_rate_value ?? 0, activeCurrencyCode),
  );

  return (
    <>
      <section className="content-grid content-grid--single">
        <article className="panel stack">
          <div className="panel__header">
            <div>
              <p className="eyebrow">Filing summary</p>
              <h2 className="nav-panel__title">Return categories</h2>
            </div>
            <div className="metric-strip">
              <Metric label="Active invoices" value={docs.total_invoices} />
              <Metric label="Cancelled invoices" value={docs.cancelled_invoices} />
              <Metric label="Active credit notes" value={docs.total_credit_notes} />
              <Metric label="Cancelled credit notes" value={docs.cancelled_credit_notes} />
              <Metric label="Debit notes" value={docs.total_debit_notes} />
            </div>
          </div>

          <div className="gstr1-categories">
            {CATEGORIES.map((category) => (
              <CategoryCard
                key={category.key}
                label={category.label}
                data={summary[category.key]}
                currency={activeCurrencyCode}
              />
            ))}
          </div>
          {zeroRateNote ? <p className="field-warning">{zeroRateNote}</p> : null}
        </article>
      </section>

      <Gstr1HsnSummary rows={summary.hsn_summary} currency={activeCurrencyCode} />
    </>
  );
}

/* ────────────────────────────────────────────────────────────────────────
   Category Card
   ──────────────────────────────────────────────────────────────────────── */

/* Taxable value leads. A return is filed on values, not on how many documents
   carried them — the count is the qualifier, which is the opposite of the way
   this card used to read. */
function CategoryCard({
  label,
  data,
  currency,
}: {
  label: string;
  data: {
    invoice_count: number;
    taxable_value: number;
    cgst: number;
    sgst: number;
    igst: number;
    total_tax: number;
  };
  currency: string;
}) {
  return (
    <div className={`gstr1-category${data.invoice_count === 0 ? ' gstr1-category--empty' : ''}`}>
      <p className="eyebrow">{label}</p>
      <p className="gstr1-category__value">{formatCurrency(data.taxable_value, currency)}</p>
      <p className="gstr1-category__meta">
        <span>{data.invoice_count} {data.invoice_count === 1 ? 'document' : 'documents'}</span>
        <span>Tax {formatCurrency(data.total_tax, currency)}</span>
      </p>
    </div>
  );
}
