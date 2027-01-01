import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import api, { getApiErrorMessage } from '../../../api/client';
import { invoiceQueryKeys } from '../../../features/invoices/queryKeys';
import type { StockShortage } from '../../../features/invoices/stockShortage';
import { initialRowValues, planStockAdd, saveStockRows, stockAddedMessage } from '../../../features/invoices/stockAddRows';
import { useInvoiceComposerStore } from '../../../store/useInvoiceComposerStore';

type StockAddRowsViewProps = {
  shortages: StockShortage[];
  values: Record<number, string>;
  added: ReadonlySet<number>;
  rowErrors: Record<number, string>;
  formError: string;
  submitting: boolean;
  onChange: (productId: number, value: string) => void;
  onCancel: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
};

/* The rows and buttons of the Add stock sheet, drawn from what it is given. */
export function StockAddRowsView({
  shortages,
  values,
  added,
  rowErrors,
  formError,
  submitting,
  onChange,
  onCancel,
  onSubmit,
}: StockAddRowsViewProps) {
  return (
    <form className="stack" onSubmit={onSubmit} noValidate>
      <div className="field-hint">
        Each number is just what this bill needs, so these items will be at 0 after you create it. Add more if you have more on hand.
      </div>
      <div style={{ display: 'grid', gap: '12px' }}>
        {shortages.map((shortage) => {
          const id = `modal-stock-add-${shortage.productId}`;
          const isAdded = added.has(shortage.productId);
          const rowError = rowErrors[shortage.productId];
          return (
            <div key={shortage.productId}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 96px', gap: '12px', alignItems: 'center' }}>
                <div style={{ minWidth: 0 }}>
                  <label htmlFor={id} style={{ fontWeight: 600 }}>{shortage.productName}</label>
                  <div id={`${id}-hint`} className="field-hint" style={{ margin: 0 }}>
                    {shortage.available} in stock · bill needs {shortage.required}{isAdded ? ' · Added' : ''}
                  </div>
                </div>
                <input
                  id={id}
                  className="input"
                  type="number"
                  step="any"
                  inputMode="decimal"
                  style={{ width: '96px', minHeight: '44px', textAlign: 'right' }}
                  value={values[shortage.productId] ?? ''}
                  onChange={(event) => onChange(shortage.productId, event.target.value)}
                  disabled={isAdded || submitting}
                  aria-invalid={rowError ? true : undefined}
                  aria-describedby={rowError ? `${id}-hint ${id}-error` : `${id}-hint`}
                />
              </div>
              {rowError ? (
                <div id={`${id}-error`} className="form-error" role="alert" style={{ marginTop: '6px' }}>{rowError}</div>
              ) : null}
            </div>
          );
        })}
      </div>
      {formError ? <div className="form-error" role="alert">{formError}</div> : null}
      <div className="button-row">
        <button type="button" className="button button--ghost" onClick={onCancel} title="Cancel adding stock" aria-label="Cancel adding stock">
          Cancel
        </button>
        <button data-tour="save-stock" className="button button--primary" disabled={submitting} title="Add stock" aria-label="Add stock">
          {submitting ? 'Adding stock...' : 'Add stock'}
        </button>
      </div>
    </form>
  );
}

/* Adds the stock for every short item on a refused bill in one go (one
   adjustment per row, one after another). A failed add stops there: the rows
   already saved are marked Added, and the next tap saves only the rest. */
export default function StockAddSheet({ shortages }: { shortages: StockShortage[] }) {
  const queryClient = useQueryClient();
  const closeStockUpdateModal = useInvoiceComposerStore((state) => state.closeStockUpdateModal);
  const setStockShortages = useInvoiceComposerStore((state) => state.setStockShortages);
  const setFeedbackSuccess = useInvoiceComposerStore((state) => state.setFeedbackSuccess);
  const [values, setValues] = useState(() => initialRowValues(shortages));
  const [added, setAdded] = useState<ReadonlySet<number>>(() => new Set());
  const [rowErrors, setRowErrors] = useState<Record<number, string>>({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  /* Closed after some rows were saved but not all: those items leave the
     notice, so opening the sheet again cannot add them twice. */
  const addedRef = useRef<ReadonlySet<number>>(new Set());
  const doneRef = useRef(false);
  useEffect(() => () => {
    if (doneRef.current || addedRef.current.size === 0) return;
    const { stockShortages } = useInvoiceComposerStore.getState();
    setStockShortages(stockShortages.filter((shortage) => !addedRef.current.has(shortage.productId)));
  }, [setStockShortages]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    const plan = planStockAdd(shortages, values, added);
    setRowErrors(plan.rowErrors);
    setFormError(plan.formError);
    if (plan.formError || Object.keys(plan.rowErrors).length > 0) return;

    setSubmitting(true);
    const result = await saveStockRows(plan.toSave, (payload) => api.post('/inventory/adjust', payload));
    const nowAdded = new Set([...added, ...result.saved]);
    addedRef.current = nowAdded;
    setAdded(nowAdded);
    setSubmitting(false);
    if (result.failed) {
      setFormError(getApiErrorMessage(result.error, 'Unable to add stock'));
      if (result.saved.length > 0) await queryClient.invalidateQueries({ queryKey: invoiceQueryKeys.all });
      return;
    }

    doneRef.current = true;
    const { stockShortages } = useInvoiceComposerStore.getState();
    closeStockUpdateModal();
    // Serial-numbered items were never in the sheet, so they stay in the notice.
    setStockShortages(stockShortages.filter((shortage) => !shortages.some((row) => row.productId === shortage.productId)));
    setFeedbackSuccess(stockAddedMessage(nowAdded.size));
    await queryClient.invalidateQueries({ queryKey: invoiceQueryKeys.all });
  }

  return (
    <StockAddRowsView
      shortages={shortages}
      values={values}
      added={added}
      rowErrors={rowErrors}
      formError={formError}
      submitting={submitting}
      onChange={(productId, value) => setValues((current) => ({ ...current, [productId]: value }))}
      onCancel={closeStockUpdateModal}
      onSubmit={handleSubmit}
    />
  );
}
