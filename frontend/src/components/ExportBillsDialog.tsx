import { useCallback, useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import ModalCloseButton from './ModalCloseButton';
import { useDialogFocus } from '../hooks/useDialogFocus';
import { useEscapeClose } from '../hooks/useEscapeClose';
import { fetchInvoiceCount, type InvoiceExportFilters } from '../features/invoices/api';
import { runExport } from '../features/invoices/exportRun';
import {
  EXPORT_FAILED,
  EXPORT_PERIODS,
  exportFiltersFor,
  billCountLine,
  initialExportPeriod,
  periodLabel,
  rangeForPeriod,
  readExportChoice,
  screenFiltersHint,
  storeExportChoice,
  type ExportChoice,
  type ExportPeriodKey,
  type ExportPeriodState,
  type ExportScreenFilters,
} from '../utils/exportPeriod';

const CHOICES: { value: ExportChoice; title: string; hint: string }[] = [
  { value: 'csv', title: 'Summary (CSV)', hint: 'One row per bill. The same file as before.' },
  {
    value: 'excel',
    title: 'Full invoice details (Excel)',
    hint: 'One row per item, with HSN, GST and totals. Sales, purchases and credit notes on separate sheets.',
  },
];

export type ExportBillsFormProps = {
  choice: ExportChoice;
  period: ExportPeriodState;
  /** `null` while the count is being fetched or could not be fetched. */
  count: number | null;
  busy: boolean;
  error: string;
  hint: string;
  /** False when no financial year is active: that chip has no dates to give. */
  fyAvailable?: boolean;
  onChoice: (choice: ExportChoice) => void;
  onPeriod: (key: ExportPeriodKey) => void;
  onDates: (from: string, to: string) => void;
  onDownload: () => void;
  onClose: () => void;
};

/** The dialog as drawn: no state of its own, so every state of it can be rendered. */
export function ExportBillsForm({
  choice, period, count, busy, error, hint, fyAvailable = true, onChoice, onPeriod, onDates, onDownload, onClose,
}: ExportBillsFormProps) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  useDialogFocus(panelRef);
  const custom = period.key === 'custom';
  const rangeInvalid = Boolean(period.from && period.to && period.from > period.to);
  const empty = count === 0;

  return (
    <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="export-bills-title">
      <div ref={panelRef} tabIndex={-1} className="modal-panel modal-panel--export" onClick={(e) => e.stopPropagation()} style={{ outline: 'none' }}>
        <div className="panel__header">
          <div>
            <p className="eyebrow">Invoices</p>
            <h2 id="export-bills-title" className="nav-panel__title">Export bills</h2>
          </div>
          <ModalCloseButton onClick={onClose} label="Close export bills" disabled={busy} />
        </div>

        <div className="stack">
          <div className="field" role="radiogroup" aria-labelledby="export-what-label">
            <span id="export-what-label" style={{ fontSize: '0.92rem', fontWeight: 700 }}>What to export</span>
            <div className="stack" style={{ gap: 8 }}>
              {CHOICES.map((option) => (
                <label
                  key={option.value}
                  className={`export-choice${choice === option.value ? ' export-choice--on' : ''}`}
                >
                  <input
                    type="radio"
                    name="export-choice"
                    value={option.value}
                    checked={choice === option.value}
                    onChange={() => onChoice(option.value)}
                  />
                  <span className="export-choice__text">
                    <span className="export-choice__title">{option.title}</span>
                    <span className="export-choice__hint">{option.hint}</span>
                  </span>
                </label>
              ))}
            </div>
          </div>

          <div className="field" role="group" aria-labelledby="export-period-label">
            <span id="export-period-label" style={{ fontSize: '0.92rem', fontWeight: 700 }}>Period</span>
            <div className="scope-presets">
              {EXPORT_PERIODS.map((option) => {
                const on = period.key === option.key;
                return (
                  <button
                    key={option.key}
                    type="button"
                    className={`scope-preset scope-preset--tap${on ? ' scope-preset--on' : ''}`}
                    aria-pressed={on}
                    disabled={option.key === 'this_fy' && !fyAvailable}
                    onClick={() => onPeriod(option.key)}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
            {custom ? (
              <div className="export-dialog__dates">
                <label className="field">
                  <span>From date</span>
                  <input
                    type="date"
                    className="input"
                    value={period.from}
                    max={period.to || undefined}
                    onChange={(e) => onDates(e.target.value, period.to)}
                  />
                </label>
                <label className="field">
                  <span>To date</span>
                  <input
                    type="date"
                    className="input"
                    value={period.to}
                    min={period.from || undefined}
                    onChange={(e) => onDates(period.from, e.target.value)}
                  />
                </label>
              </div>
            ) : (
              <span>{period.from && period.to ? periodLabel(period.from, period.to) : ''}</span>
            )}
          </div>

          <div aria-live="polite" style={{ marginTop: -8 }}>
            {empty ? (
              <>
                <p className="error-text" style={{ margin: 0, fontWeight: 700 }}>No bills in this period.</p>
                <p style={{ margin: 0 }}>
                  Nothing will download. Pick another period, or clear the search and filters on the screen.
                </p>
              </>
            ) : count !== null ? (
              <p style={{ margin: 0, fontWeight: 700 }}>{billCountLine(count)}</p>
            ) : null}
          </div>

          <p style={{ margin: 0 }}>{hint}</p>

          {error ? <p className="error-text" role="alert" style={{ margin: 0 }}>{error}</p> : null}

          <div className="export-dialog__actions">
            <button
              type="button"
              className={`button button--primary${busy ? ' is-busy' : ''}`}
              disabled={busy || empty || rangeInvalid}
              onClick={onDownload}
            >
              {busy ? 'Preparing…' : (
                <>
                  <Download size={16} aria-hidden="true" />
                  {choice === 'excel' ? 'Download Excel' : 'Download CSV'}
                </>
              )}
            </button>
            <button type="button" className="button button--ghost" disabled={busy} onClick={onClose}>
              Cancel
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

type ExportBillsDialogProps = {
  /** The screen's own filters. Its dates are only where the period starts. */
  filters: InvoiceExportFilters;
  activeFY: { start_date: string; end_date: string } | null;
  onClose: () => void;
  /** The dialog has closed itself after a download; this is the toast text. */
  onDone: (message: string) => void;
};

export default function ExportBillsDialog({ filters, activeFY, onClose, onDone }: ExportBillsDialogProps) {
  const [choice, setChoice] = useState<ExportChoice>(readExportChoice);
  const [period, setPeriod] = useState<ExportPeriodState>(
    () => initialExportPeriod(filters.dateFrom ?? '', filters.dateTo ?? '', activeFY),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const rangeInvalid = Boolean(period.from && period.to && period.from > period.to);
  const exportFilters = exportFiltersFor(filters, period);

  const countQuery = useQuery({
    queryKey: ['invoices', 'export-count', exportFilters],
    queryFn: () => fetchInvoiceCount(exportFilters),
    enabled: !rangeInvalid,
    retry: false,
    staleTime: 0,
  });

  const guardedClose = useCallback(() => {
    if (!busy) onClose();
  }, [busy, onClose]);
  useEscapeClose(guardedClose);

  // A new period or choice makes the old failure message wrong.
  useEffect(() => { setError(''); }, [choice, period]);

  function chooseDialogPeriod(key: ExportPeriodKey) {
    if (key === 'custom') {
      setPeriod((current) => ({ ...current, key: 'custom' }));
      return;
    }
    const range = rangeForPeriod(key, activeFY);
    if (range) setPeriod({ key, ...range });
  }

  async function handleDownload() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const message = await runExport(choice, exportFilters);
      storeExportChoice(choice);
      onDone(message);
    } catch {
      setError(EXPORT_FAILED);
      setBusy(false);
    }
  }

  return (
    <ExportBillsForm
      choice={choice}
      period={period}
      count={rangeInvalid ? null : (countQuery.data ?? null)}
      busy={busy}
      error={error}
      fyAvailable={Boolean(activeFY)}
      hint={screenFiltersHint({
        search: filters.search,
        voucherType: filters.voucherType ?? 'all',
        showCancelled: filters.showCancelled,
        productFiltered: typeof filters.productId === 'number',
      } satisfies ExportScreenFilters)}
      onChoice={setChoice}
      onPeriod={chooseDialogPeriod}
      onDates={(from, to) => setPeriod({ key: 'custom', from, to })}
      onDownload={() => void handleDownload()}
      onClose={guardedClose}
    />
  );
}
