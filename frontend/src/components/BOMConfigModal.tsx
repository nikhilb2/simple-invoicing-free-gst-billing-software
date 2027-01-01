import { useEffect, useRef, useState } from 'react';
import { Trash2 } from 'lucide-react';
import ModalCloseButton from './ModalCloseButton';
import { useEscapeClose } from '../hooks/useEscapeClose';
import { getApiErrorMessage } from '../api/client';
import type { BOMComponent, Product } from '../types/api';
import { fetchBOM, createBOMEntry, updateBOMEntry, deleteBOMEntry } from '../services/bomApi';
import ProductCombobox from './ProductCombobox';
import { bomError, bomSuccess, clearBomMessage, scheduleBomSuccessClear, type BomMessage } from './bomMessage';
import api from '../api/client';
import type { PaginatedProducts } from '../types/api';

type BOMConfigModalProps = {
  productId: number;
  productName: string;
  onClose: () => void;
};

export default function BOMConfigModal({ productId, productName, onClose }: BOMConfigModalProps) {
  const [components, setComponents] = useState<BOMComponent[]>([]);
  const [allProducts, setAllProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  // One message at a time: an error or a success, never both.
  const [message, setMessage] = useState<BomMessage>(null);
  // Focus the part picker after an add, with its list closed until typing.
  const [pickerFocus, setPickerFocus] = useState<{ id: number; open: boolean }>({ id: 0, open: false });
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Add row state
  const [addComponentId, setAddComponentId] = useState('');
  const [addQty, setAddQty] = useState('1');
  const [adding, setAdding] = useState(false);

  // Inline edit qty state: bomId -> draft string
  const [editQty, setEditQty] = useState<Record<number, string>>({});
  const [savingId, setSavingId] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  useEscapeClose(onClose);

  useEffect(() => {
    void loadData(true);
  }, [productId]);

  // A success line clears itself after a few seconds. The cleanup cancels
  // the timer when a new message replaces it or the editor closes.
  useEffect(() => {
    const timer = scheduleBomSuccessClear(message, () => setMessage(clearBomMessage()));
    return () => {
      if (timer) clearTimeout(timer);
    };
  }, [message]);

  function focusPicker() {
    setPickerFocus((prev) => ({ id: prev.id + 1, open: false }));
  }

  async function loadData(showLoading = false) {
    try {
      if (showLoading) setLoading(true);
      const [bomData, productsRes] = await Promise.all([
        fetchBOM(productId),
        api.get<PaginatedProducts>('/products/', { params: { page: 1, page_size: 30 } }),
      ]);
      setComponents(bomData);
      // Exclude the product itself from component options
      setAllProducts(productsRes.data.items.filter((p) => p.id !== productId));
    } catch (err) {
      setMessage(bomError(getApiErrorMessage(err, "Couldn't load parts. Try again.")));
    } finally {
      if (showLoading) setLoading(false);
    }
  }

  function handleComboboxQueryChange(query: string) {
    setMessage(clearBomMessage());
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    searchTimerRef.current = setTimeout(() => {
      void (async () => {
        try {
          const res = await api.get<PaginatedProducts>('/products/', {
            params: { page: 1, page_size: 30, search: query.trim() },
          });
          setAllProducts(res.data.items.filter((p) => p.id !== productId));
        } catch {
          // silently ignore search errors
        }
      })();
    }, 250);
  }

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    const componentId = Number(addComponentId);
    const qty = Number(addQty);
    if (!componentId || qty <= 0) return;

    try {
      setAdding(true);
      setMessage(clearBomMessage());
      await createBOMEntry({ product_id: productId, component_product_id: componentId, quantity_required: qty });
      setAddComponentId('');
      setAddQty('1');
      await loadData();
      setMessage((prev) => (prev?.kind === 'error' ? prev : bomSuccess('Part added.')));
      focusPicker();
    } catch (err) {
      setMessage(bomError(getApiErrorMessage(err, "Couldn't add this part. Try again.")));
      focusPicker();
    } finally {
      setAdding(false);
    }
  }

  async function handleSaveQty(bomId: number) {
    const qty = Number(editQty[bomId]);
    if (!qty || qty <= 0) return;

    try {
      setSavingId(bomId);
      setMessage(clearBomMessage());
      await updateBOMEntry(bomId, { quantity_required: qty });
      setEditQty((prev) => {
        const next = { ...prev };
        delete next[bomId];
        return next;
      });
      await loadData();
      setMessage((prev) => (prev?.kind === 'error' ? prev : bomSuccess('Quantity updated.')));
    } catch (err) {
      setMessage(bomError(getApiErrorMessage(err, 'Unable to update quantity')));
    } finally {
      setSavingId(null);
    }
  }

  async function handleDelete(bomId: number) {
    try {
      setDeletingId(bomId);
      setMessage(clearBomMessage());
      await deleteBOMEntry(bomId);
      await loadData();
      setMessage((prev) => (prev?.kind === 'error' ? prev : bomSuccess('Part removed.')));
    } catch (err) {
      setMessage(bomError(getApiErrorMessage(err, "Couldn't remove this part. Try again.")));
    } finally {
      setDeletingId(null);
    }
  }

  const totalCost = components.reduce(
    (sum, c) => sum + c.component_price * c.quantity_required,
    0
  );

  return (
    <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="bom-modal-title">
      <div className="modal-panel" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '640px', width: '100%' }}>
        <div className="panel__header">
          <div>
            <p className="eyebrow">Parts</p>
            <h2 id="bom-modal-title" className="nav-panel__title">{productName}</h2>
          </div>
          <ModalCloseButton onClick={onClose} label="Close parts" />
        </div>

        {loading ? (
          <p style={{ padding: '16px 0', color: 'var(--color-text-muted)' }}>Loading parts…</p>
        ) : (
          <div className="stack">
            {/* Add part form */}
            <form onSubmit={handleAdd} className="stack" style={{ gap: '8px' }}>
              <p style={{ fontWeight: 600, fontSize: '0.875rem' }}>Add a part</p>
              <div className="field-grid">
                <div className="field field--full">
                  <label htmlFor="bom-component-select">Part</label>
                  <ProductCombobox
                    id="bom-component-select"
                    products={allProducts}
                    value={addComponentId}
                    onChange={(id) => { setMessage(clearBomMessage()); setAddComponentId(id); }}
                    focusRequest={pickerFocus}
                    onQueryChange={handleComboboxQueryChange}
                    required
                  />
                </div>
                <div className="field">
                  <label htmlFor="bom-component-qty">Qty for one</label>
                  <input
                    id="bom-component-qty"
                    className="input"
                    type="number"
                    min="0.001"
                    step="0.001"
                    value={addQty}
                    onChange={(e) => { setMessage(clearBomMessage()); setAddQty(e.target.value); }}
                    required
                  />
                </div>
              </div>
              <div className="button-row">
                <button
                  className="button button--primary"
                  disabled={adding || !addComponentId}
                  title="Add part"
                  aria-label="Add part"
                >
                  {adding ? 'Adding…' : 'Add part'}
                </button>
              </div>
              {message?.kind === 'error' ? (
                <p className="form-error" role="alert">{message.text}</p>
              ) : message?.kind === 'success' ? (
                <p className="field-hint" role="status" style={{ color: 'var(--color-success-text)', margin: 0 }}>{message.text}</p>
              ) : null}
            </form>

            {/* Parts list */}
            {components.length === 0 ? (
              <p style={{ color: 'var(--color-text-muted)', fontSize: '0.875rem' }}>
                No parts yet. Pick the first part above.
              </p>
            ) : (
              <div className="table-list">
                {components.map((c) => {
                  const isDirty = editQty[c.id] !== undefined;
                  return (
                    <div key={c.id} className="table-row">
                      <div className="table-row__meta">
                        <strong>{c.component_name}</strong>
                        <span className="table-subtext">{c.component_sku} · {c.component_unit}</span>
                      </div>
                      <div className="table-row__actions" style={{ alignItems: 'center', flexWrap: 'nowrap' }}>
                        <input
                          className="input"
                          type="number"
                          min="0.001"
                          step="0.001"
                          style={{ width: '90px' }}
                          value={isDirty ? editQty[c.id] : String(c.quantity_required)}
                          onChange={(e) => { setMessage(clearBomMessage()); setEditQty((prev) => ({ ...prev, [c.id]: e.target.value })); }}
                          aria-label={`Quantity for ${c.component_name}`}
                        />
                        {isDirty ? (
                          <button
                            type="button"
                            className="button button--secondary"
                            style={{ padding: '4px 10px', fontSize: '0.8rem' }}
                            disabled={savingId === c.id}
                            onClick={() => void handleSaveQty(c.id)}
                            title="Save quantity"
                            aria-label={`Save quantity for ${c.component_name}`}
                          >
                            {savingId === c.id ? 'Saving…' : 'Save'}
                          </button>
                        ) : null}
                        <button
                          type="button"
                          className="button button--danger button--icon"
                          disabled={deletingId === c.id}
                          onClick={() => void handleDelete(c.id)}
                          title={`Remove ${c.component_name} from parts`}
                          aria-label={`Remove ${c.component_name} from parts`}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {components.length > 0 ? (
              <p style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)', textAlign: 'right' }}>
                Parts cost for one: <strong>{totalCost.toFixed(2)}</strong>
              </p>
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
}
