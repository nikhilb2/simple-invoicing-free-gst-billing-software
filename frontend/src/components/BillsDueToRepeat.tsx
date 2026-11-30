import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate } from 'react-router-dom';
import { Repeat } from 'lucide-react';
import { getApiErrorMessage } from '../api/client';
import type { DueToRepeat, InvoiceRepeat } from '../types/api';
import { fetchBillsDueToRepeat, skipRepeat, stopRepeat } from '../features/invoices/api';
import { invoiceQueryKeys } from '../features/invoices/queryKeys';
import formatCurrency from '../utils/formatting';
import {
  DUE_CARD_ID,
  DUE_CARD_LIMIT,
  DUE_CARD_NOTE,
  billMonth,
  dueCardHeading,
  dueLabel,
  dueRowLine,
  skippedToast,
  stopDialogBody,
  stoppedToast,
} from '../utils/invoiceRepeat';
import ConfirmDialog from './ConfirmDialog';
import StatusToasts from './StatusToasts';

export type RepeatBusy = { id: number; action: 'skip' | 'stop' } | null;

type ListProps = {
  due: DueToRepeat | undefined;
  currencyCode: string;
  busy: RepeatBusy;
  showAll: boolean;
  onShowAll: () => void;
  onCreate: (row: InvoiceRepeat) => void;
  onSkip: (row: InvoiceRepeat) => void;
  onStop: (row: InvoiceRepeat) => void;
};

function customerOf(row: InvoiceRepeat): string {
  return row.ledger_name || 'this customer';
}

/**
 * The "Bills due to repeat" card (#1225): one row per due bill, oldest due first.
 * Renders nothing while loading, on an error, or when nothing is due.
 */
export function BillsDueToRepeatList({ due, currencyCode, busy, showAll, onShowAll, onCreate, onSkip, onStop }: ListProps) {
  const rows = (due?.items ?? []).filter((row) => row.repeat_next_date && row.repeat_day);
  if (!due || rows.length === 0) return null;
  const shown = showAll ? rows : rows.slice(0, DUE_CARD_LIMIT);
  const titleId = `${DUE_CARD_ID}-title`;

  return (
    <section className="panel bills-due" id={DUE_CARD_ID} aria-labelledby={titleId}>
      <div className="bills-due__head">
        <h2 id={titleId} className="nav-panel__title bills-due__title">
          <Repeat size={14} aria-hidden="true" />
          {dueCardHeading(rows.length)}
        </h2>
        <p className="muted-text bills-due__note">{DUE_CARD_NOTE}</p>
      </div>
      <ul className="bills-due__list">
        {shown.map((row) => {
          const nextDate = row.repeat_next_date as string;
          const month = billMonth(nextDate);
          const customer = customerOf(row);
          const label = dueLabel(nextDate, due.as_of_date);
          const rowBusy = busy?.id === row.id ? busy.action : null;
          return (
            <li key={row.id} className="bills-due__row" data-testid="bill-due-row">
              <div className="bills-due__text">
                <p className="bills-due__customer">{customer}</p>
                <p className="bills-due__meta">
                  {dueRowLine({
                    nextDate,
                    invoiceNumber: row.invoice_number,
                    totalText: formatCurrency(row.total_amount, currencyCode),
                    day: row.repeat_day as number,
                  })}
                </p>
              </div>
              <p className={`bills-due__when bills-due__when--${label.tone}`}>{label.text}</p>
              <div className="bills-due__actions">
                <button
                  type="button"
                  className="button button--primary bills-due__create"
                  aria-label={`Create ${month} bill for ${customer}`}
                  disabled={rowBusy !== null}
                  onClick={() => onCreate(row)}
                >
                  Create bill
                </button>
                <div className="bills-due__more">
                  <button
                    type="button"
                    className={`link-button link-button--tap${rowBusy === 'skip' ? ' is-busy' : ''}`}
                    aria-label={`Skip ${month} for ${customer}`}
                    aria-busy={rowBusy === 'skip' || undefined}
                    disabled={rowBusy !== null}
                    onClick={() => onSkip(row)}
                  >
                    Skip {month}
                  </button>
                  <button
                    type="button"
                    className={`link-button link-button--tap${rowBusy === 'stop' ? ' is-busy' : ''}`}
                    aria-label={`Stop repeating the bill for ${customer}`}
                    aria-busy={rowBusy === 'stop' || undefined}
                    disabled={rowBusy !== null}
                    onClick={() => onStop(row)}
                  >
                    Stop repeating
                  </button>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      {!showAll && rows.length > DUE_CARD_LIMIT ? (
        <button type="button" className="link-button link-button--tap bills-due__all" onClick={onShowAll}>
          Show all {rows.length}
        </button>
      ) : null}
    </section>
  );
}

/** The card with its data, Skip and Stop. Search and the financial year never change it. */
export default function BillsDueToRepeat({ currencyCode }: { currencyCode: string }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState<RepeatBusy>(null);
  const [showAll, setShowAll] = useState(false);
  const [stopping, setStopping] = useState<InvoiceRepeat | null>(null);
  const [success, setSuccess] = useState('');
  const [error, setError] = useState('');
  const { data } = useQuery({ queryKey: invoiceQueryKeys.dueToRepeat, queryFn: fetchBillsDueToRepeat });

  /* The composer's "Review →" link lands here: scroll to the card once it has loaded. */
  const { hash } = useLocation();
  const scrolledRef = useRef(false);
  const hasRows = Boolean(data?.items.length);
  useEffect(() => {
    if (scrolledRef.current || !hasRows || hash !== `#${DUE_CARD_ID}`) return;
    scrolledRef.current = true;
    document.getElementById(DUE_CARD_ID)?.scrollIntoView({ block: 'start' });
  }, [hasRows, hash]);

  function refresh() {
    // The whole invoice family: the Monthly chip moves or goes with the series.
    void queryClient.invalidateQueries({ queryKey: invoiceQueryKeys.all });
  }

  const skip = useMutation({
    mutationFn: (row: InvoiceRepeat) => skipRepeat(row.id),
    onMutate: (row) => setBusy({ id: row.id, action: 'skip' }),
    onSuccess: (result, row) => {
      setSuccess(skippedToast(row.repeat_next_date as string, customerOf(row), result.repeat_next_date));
      refresh();
    },
    onError: (err) => setError(getApiErrorMessage(err, 'Couldn’t skip this month. Try again.')),
    onSettled: () => setBusy(null),
  });

  const stop = useMutation({
    mutationFn: (row: InvoiceRepeat) => stopRepeat(row.id),
    onMutate: (row) => setBusy({ id: row.id, action: 'stop' }),
    onSuccess: (_result, row) => {
      setSuccess(stoppedToast(row.invoice_number));
      refresh();
    },
    onError: (err) => setError(getApiErrorMessage(err, 'Couldn’t stop the repeat. Try again.')),
    onSettled: () => setBusy(null),
  });

  return (
    <>
      <BillsDueToRepeatList
        due={data}
        currencyCode={currencyCode}
        busy={busy}
        showAll={showAll}
        onShowAll={() => setShowAll(true)}
        onCreate={(row) => navigate(`/invoices?repeat=${row.id}`)}
        onSkip={(row) => skip.mutate(row)}
        onStop={(row) => setStopping(row)}
      />
      {stopping ? (
        <ConfirmDialog
          title="Stop repeating this bill?"
          message={stopDialogBody(customerOf(stopping))}
          confirmText="Stop repeating"
          cancelText="Keep"
          danger
          onConfirm={() => {
            const row = stopping;
            setStopping(null);
            stop.mutate(row);
          }}
          onCancel={() => setStopping(null)}
        />
      ) : null}
      <StatusToasts
        success={success}
        error={error}
        onClearSuccess={() => setSuccess('')}
        onClearError={() => setError('')}
      />
    </>
  );
}
