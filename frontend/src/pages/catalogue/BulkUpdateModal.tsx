import { useRef, useState, type ReactNode } from 'react';
import { TriangleAlert } from 'lucide-react';
import api, { getApiErrorCode, getApiErrorMessage } from '../../api/client';
import ModalCloseButton from '../../components/ModalCloseButton';
import { useEscapeClose } from '../../hooks/useEscapeClose';
import { useDialogFocus } from '../../hooks/useDialogFocus';
import { plural } from '../../utils/formatting';

const endpoint = '/products/bulk-update';
const labels: Record<string, string> = {
  purchase_price: 'Purchase price (excl. GST)',
  price: 'Selling price (excl. GST)',
  hsn_sac: 'HSN/SAC',
  stock: 'Replacement stock',
};

type Preview = {
  token: string | null;
  errors: { row: number; message: string; code?: string }[];
  changes: { id: number; name: string; fields: Record<string, { old: string | null; new: string }> }[];
};

const IMPORT_SHEET = 'bulk_update_import_sheet';
const UNKNOWN_ID = 'unknown_product_id';

type Refusal = { message: string; code: string | null };

/** The red alert box the Import dialog uses, with an optional ghost button to Import under it. */
function RefusalAlert({
  children,
  onOpenImport,
}: {
  children: ReactNode;
  onOpenImport?: () => void;
}) {
  return (
    <>
      <p className="catalogue-import__alert" role="alert">
        <TriangleAlert size={16} aria-hidden="true" />
        <span>{children}</span>
      </p>
      {onOpenImport && (
        <button type="button" className="button button--ghost bulk-update__import-button"
          onClick={onOpenImport}>Use Import instead</button>
      )}
    </>
  );
}

/** The backend's message, with the import-sheet column names in bold. */
function importSheetMessage(message: string) {
  return message.split(/(Item Name|Item Code)/).map((part, index) =>
    index % 2 ? <strong key={index}>{part}</strong> : part);
}

export function BulkUpdateRefusal({
  refusal,
  onOpenImport,
}: {
  refusal: Refusal;
  onOpenImport: () => void;
}) {
  if (refusal.code === IMPORT_SHEET) {
    return <RefusalAlert onOpenImport={onOpenImport}>{importSheetMessage(refusal.message)}</RefusalAlert>;
  }
  if (refusal.code === 'bulk_update_unknown_columns') {
    return <RefusalAlert>{refusal.message}</RefusalAlert>;
  }
  return <p role="alert">{refusal.message}</p>;
}

export function UnknownIdsNotice({ count, onOpenImport }: { count: number; onOpenImport: () => void }) {
  return (
    <RefusalAlert onOpenImport={onOpenImport}>
      <strong>
        {count === 1 ? '1 row has' : `${count} rows have`} a Product ID that isn&apos;t in your catalogue.
      </strong>{' '}
      Bulk update can&apos;t add new items. Add new items with Import, then download the update CSV again.
    </RefusalAlert>
  );
}

export function BulkUpdateEmpty({ onOpenImport }: { onOpenImport: () => void }) {
  return (
    <>
      <p className="field-hint">
        <strong>Your catalogue has no items yet.</strong> Bulk update changes the price, HSN or
        stock of items you already have. To add items from your own sheet, use Import.
      </p>
      <button type="button" className="button button--primary bulk-update__import-button"
        onClick={onOpenImport}>Import items from CSV</button>
    </>
  );
}

export default function BulkUpdateModal({
  productCount = null,
  onClose,
  onSaved,
  onOpenImport,
}: {
  /** Items in the whole catalogue (not the filtered list); null when unknown. */
  productCount?: number | null;
  onClose: () => void;
  onSaved: (count: number) => void;
  onOpenImport: () => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [confirmStock, setConfirmStock] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Refusal | null>(null);
  const pending = useRef(false);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const unknownIds = preview?.errors.filter((e) => e.code === UNKNOWN_ID).length ?? 0;
  const hasStock = preview?.changes.some((change) => change.fields.stock);
  const close = () => { if (!pending.current) onClose(); };
  useEscapeClose(close);
  useDialogFocus(panelRef);

  async function run(action: () => Promise<void>) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError({
        message: getApiErrorMessage(err, 'Bulk update could not be completed.'),
        code: getApiErrorCode(err),
      });
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  async function download() {
    const { data } = await api.get<Blob>(endpoint + '/export', { responseType: 'blob' });
    const url = URL.createObjectURL(data);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'bulk-product-update.csv';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function review() {
    if (!file) return;
    setPreview(null);
    setConfirmStock(false);
    const form = new FormData();
    form.append('file', file);
    const { data } = await api.post<Preview>(endpoint + '/preview', form);
    setPreview(data);
  }

  async function save() {
    if (!preview?.token || (hasStock && !confirmStock)) return;
    const { data } = await api.post<{ updated: number }>(endpoint + '/confirm', {
      token: preview.token,
      confirm_stock: confirmStock,
    });
    onSaved(data.updated);
  }

  return (
    <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="bulk-update-title"
      onClick={(event) => { if (event.target === event.currentTarget) close(); }}>
      <div ref={panelRef} tabIndex={-1} className="modal-panel" style={{ outline: 'none' }}>
        <div className="panel__header">
          <h2 id="bulk-update-title" className="nav-panel__title">Bulk update products</h2>
          <ModalCloseButton onClick={close} label="Close bulk product update" />
        </div>
        <div className="catalogue-import__body">
          {productCount === 0 ? <BulkUpdateEmpty onOpenImport={onOpenImport} /> : (<>
          <p className="field-hint">
            <strong>Change the price, HSN or stock of items already in your catalogue.</strong>{' '}
            To add new items, use Import.
          </p>
          <p className="field-hint">
            Edit the exported CSV and keep the product IDs. Blank cells leave values unchanged.
            Enter 0 to set a value to zero. Keep the HSN: prefix to preserve leading zeros.
          </p>
          <p className="field-hint">
            Set each price’s GST column to Inclusive or Exclusive. The preview shows the
            amount stored before GST. Current Stock is for reference. Use Replacement Stock
            only when you intend to set a new on-hand quantity.
          </p>
          <button type="button" className="button button--ghost" disabled={busy}
            onClick={() => void run(download)}>Download update CSV</button>
          <label htmlFor="bulk-update-csv">Updated CSV</label>
          <input id="bulk-update-csv" type="file" accept=".csv,text/csv" disabled={busy}
            onChange={(event) => {
              setFile(event.target.files?.[0] ?? null);
              setPreview(null);
              setConfirmStock(false);
              setError(null);
            }} />
          <button type="button" className="button button--secondary" disabled={!file || busy}
            onClick={() => void run(review)}>Preview changes</button>
          {error && <BulkUpdateRefusal refusal={error} onOpenImport={onOpenImport} />}
          {preview && (
            <>
              {unknownIds > 0 && <UnknownIdsNotice count={unknownIds} onOpenImport={onOpenImport} />}
              {preview.errors.length > 0 && (
                <ul role="alert">
                  {preview.errors.map(({ row, message }) => <li key={row}>Row {row}. {message}</li>)}
                </ul>
              )}
              {preview.errors.length > 0 && preview.changes.length > 0 && (
                <p role="status">Fix the rows above in your CSV and preview again. Nothing can be saved until every row is valid.</p>
              )}
              {!preview.errors.length && !preview.changes.length && <p role="status">No changes found.</p>}
              {preview.changes.length > 0 && (
                <div style={{ overflowX: 'auto' }}>
                  <table className="table">
                    <caption>Proposed changes</caption>
                    <thead><tr><th>Product</th><th>Field</th><th>Old</th><th>New</th></tr></thead>
                    <tbody>
                      {preview.changes.flatMap((change) => Object.entries(change.fields).map(([field, values]) => (
                        <tr key={change.id + ':' + field}>
                          <td>{change.name} (#{change.id})</td>
                          <td>{labels[field]}</td>
                          <td>{values.old ?? '—'}</td>
                          <td>{values.new}</td>
                        </tr>
                      )))}
                    </tbody>
                  </table>
                </div>
              )}
              {preview.token && hasStock && (
                <label>
                  <input type="checkbox" checked={confirmStock} disabled={busy}
                    onChange={(event) => setConfirmStock(event.target.checked)} />
                  {' '}Confirm replacement of the stock quantities shown above
                </label>
              )}
              {preview.token && (
                <button type="button" className="button button--primary"
                  disabled={busy || (hasStock && !confirmStock)} onClick={() => void run(save)}>
                  Save {plural(preview.changes.length, 'product update')}
                </button>
              )}
            </>
          )}
          </>)}
        </div>
      </div>
    </div>
  );
}
