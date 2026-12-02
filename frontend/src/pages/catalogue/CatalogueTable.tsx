import { useEffect, useRef } from 'react';
import type { ReactElement } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  Copy,
  Factory,
  Pencil,
  ScanBarcode,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import formatCurrency, { formatDate } from '../../utils/formatting';
import { deepLinkClass } from '../../utils/deepLink';
import PublishToMarketplaceButton from '../../components/PublishToMarketplaceButton';
import { cancelsRowEdit, formatQuantity, isLowStock } from './types';
import type { CatalogueRow, RowEdit, RowEditField, SortKey, SortOrder } from './types';

/**
 * The catalogue grid.
 *
 * A real <table>, not a div feed: the three pages this replaces rendered rows as
 * flex cards with no header, so no column had a name and nothing lined up. With
 * real headers the header row can also carry the sort controls, instead of the
 * detached "Sort:" button strip the old Inventory page used.
 *
 * Editing is per ROW, not per cell. The old grid saved one cell per request —
 * a full product was ~24 clicks and 24 round trips, and clicking a second cell
 * silently discarded the first one's unsaved text. Here a row opens as a set of
 * fields with one Save.
 */

/** Columns that carry a numeric figure, right-aligned by convention. */
type Column = {
  key: string;
  label: string;
  sort?: SortKey;
  numeric?: boolean;
  /** Hidden below the wide breakpoint to keep the core columns readable. */
  secondary?: boolean;
  /** The word on a phone, where the header row is a "Sort:" strip (desktop keeps `label`). */
  phoneLabel?: string;
};

const COLUMNS: Column[] = [
  { key: 'product', label: 'Product', sort: 'name' },
  { key: 'stock', label: 'Stock', sort: 'stock', numeric: true },
  { key: 'selling', label: 'Selling', phoneLabel: 'Price', sort: 'price', numeric: true },
  { key: 'purchase', label: 'Purchase', sort: 'purchase_price', numeric: true, secondary: true },
  { key: 'reorder', label: 'Reorder', sort: 'reorder_level', numeric: true, secondary: true },
  { key: 'gst', label: 'GST', sort: 'gst_rate', numeric: true, secondary: true },
  { key: 'lastSold', label: 'Last sold', sort: 'last_sold', secondary: true },
  { key: 'actions', label: 'Actions' },
];

type CatalogueTableProps = {
  rows: CatalogueRow[];
  loading: boolean;
  currencyCode: string;
  sortBy: SortKey;
  sortOrder: SortOrder;
  onSort: (key: SortKey) => void;
  highlightId: number | null;
  editingId: number | null;
  editValues: RowEdit | null;
  savingId: number | null;
  rowError: string;
  onEditChange: (next: RowEdit) => void;
  /** Which input the editor focuses when it opens (the name unless a cell asked otherwise). */
  editFocus?: RowEditField;
  onStartEdit: (row: CatalogueRow, field?: RowEditField) => void;
  onCancelEdit: () => void;
  onSaveEdit: () => void;
  onAdjustStock: (row: CatalogueRow) => void;
  onOpenSerials: (row: CatalogueRow) => void;
  onConfigureBom: (row: CatalogueRow) => void;
  /** Opens the full product form; 'stock' lands focus on the stock-counting checkbox. */
  onOpenFullEdit: (row: CatalogueRow, focus?: 'stock') => void;
  onDuplicate: (row: CatalogueRow) => void;
  onDelete: (row: CatalogueRow) => void;
};

export default function CatalogueTable({
  rows,
  loading,
  currencyCode,
  sortBy,
  sortOrder,
  onSort,
  highlightId,
  editingId,
  editValues,
  savingId,
  rowError,
  editFocus = 'name',
  onEditChange,
  onStartEdit,
  onCancelEdit,
  onSaveEdit,
  onAdjustStock,
  onOpenSerials,
  onConfigureBom,
  onOpenFullEdit,
  onDuplicate,
  onDelete,
}: CatalogueTableProps) {
  const firstEditRef = useRef<HTMLInputElement | null>(null);
  const priceEditRef = useRef<HTMLInputElement | null>(null);

  /* The row whose editor closed last: focus goes back to its Price button so a
     keyboard or screen-reader user is not dropped at the top of the page. */
  const returnFocusId = useRef<number | null>(null);
  const prevEditingId = useRef<number | null>(null);

  useEffect(() => {
    if (prevEditingId.current !== null && editingId === null) {
      returnFocusId.current = prevEditingId.current;
    }
    prevEditingId.current = editingId;
  }, [editingId]);

  /* After the editing row is replaced by the plain row (Save or Cancel). */
  useEffect(() => {
    if (editingId !== null || loading || returnFocusId.current === null) return;
    const id = returnFocusId.current;
    returnFocusId.current = null;
    document
      .querySelector<HTMLButtonElement>(`#catalogue-row-${id} .catalogue-price-button`)
      ?.focus();
  }, [editingId, loading]);

  useEffect(() => {
    if (editingId === null) return;
    if (editFocus === 'selling_price') {
      // Select the amount so typing replaces it, the same as tabbing into it.
      priceEditRef.current?.focus();
      priceEditRef.current?.select();
      // On a phone the keyboard covers the lower half of the screen: put the
      // field in the middle of what is left.
      if (window.matchMedia('(max-width: 720px)').matches) {
        priceEditRef.current?.scrollIntoView({ block: 'center' });
      }
    } else {
      firstEditRef.current?.focus();
    }
  }, [editingId, editFocus]);

  return (
    <div className="catalogue-table-wrap">
      <table className="catalogue-table" role="table">
        <caption className="sr-only">Products</caption>
        <thead role="rowgroup">
          <tr role="row">
            {COLUMNS.map((column) => {
              const active = column.sort && sortBy === column.sort;
              const className = [
                column.numeric ? 'catalogue-table__num' : '',
                column.secondary ? 'catalogue-table__col--secondary' : '',
              ]
                .filter(Boolean)
                .join(' ');
              return (
                <th
                  key={column.key}
                  className={className || undefined}
                  role="columnheader"
                  scope="col"
                  aria-sort={
                    active ? (sortOrder === 'asc' ? 'ascending' : 'descending') : undefined
                  }
                >
                  {column.sort ? (
                    <button
                      type="button"
                      className={`catalogue-sort${active ? ' catalogue-sort--active' : ''}`}
                      onClick={() => onSort(column.sort as SortKey)}
                    >
                      {column.phoneLabel ? (
                        <>
                          <span className="catalogue-sort__desktop">{column.label}</span>
                          <span className="catalogue-sort__phone">{column.phoneLabel}</span>
                        </>
                      ) : (
                        column.label
                      )}
                      {/* The direction has to be visible, not only announced: the
                          old pages showed a bidirectional icon that never changed,
                          so sighted users could not tell asc from desc. */}
                      {active ? (
                        sortOrder === 'asc' ? (
                          <ArrowUp size={13} aria-hidden="true" />
                        ) : (
                          <ArrowDown size={13} aria-hidden="true" />
                        )
                      ) : (
                        <ArrowUpDown size={13} aria-hidden="true" />
                      )}
                    </button>
                  ) : (
                    column.label
                  )}
                </th>
              );
            })}
          </tr>
        </thead>

        <tbody role="rowgroup">
          {loading
            ? [0, 1, 2, 3, 4].map((index) => (
                <tr key={`skeleton-${index}`} role="row" aria-hidden="true">
                  {COLUMNS.map((column) => (
                    <td
                      key={column.key}
                      role="cell"
                      className={column.secondary ? 'catalogue-table__col--secondary' : undefined}
                    >
                      <span className="skeleton catalogue-table__skeleton" />
                    </td>
                  ))}
                </tr>
              ))
            : rows.map((row) => {
                const editing = editingId === row.id;
                const saving = savingId === row.id;
                const low = isLowStock(row);

                if (editing && editValues) {
                  return (
                    <tr
                      key={row.id}
                      id={`catalogue-row-${row.id}`}
                      role="row"
                      className={deepLinkClass(
                        highlightId === row.id,
                        'catalogue-row catalogue-row--editing',
                      )}
                      onKeyDown={(e) => {
                        if (cancelsRowEdit(e.key, saving)) onCancelEdit();
                      }}
                    >
                      <td role="cell">
                        <div className="catalogue-edit-pair">
                          <label className="catalogue-edit-field">
                            <span className="catalogue-edit-field__label">Product name</span>
                            <input
                              ref={firstEditRef}
                              className="input input--grid"
                              value={editValues.name}
                              aria-label="Product name"
                              onChange={(e) => onEditChange({ ...editValues, name: e.target.value })}
                            />
                          </label>
                          <label className="catalogue-edit-field">
                            <span className="catalogue-edit-field__label">SKU</span>
                            <input
                              className="input input--grid catalogue-edit-pair__sku"
                              value={editValues.sku}
                              aria-label="SKU"
                              onChange={(e) => onEditChange({ ...editValues, sku: e.target.value })}
                            />
                          </label>
                        </div>
                      </td>
                      <td role="cell" className="catalogue-table__num">
                        {/* Stock is never a free-text cell — it moves only through
                            the audited adjustment flow. */}
                        <span className="catalogue-table__locked">
                          <span className="catalogue-cell-label">Stock </span>
                          {formatQuantity(row.current_stock, row.allow_decimal)}
                          <span className="catalogue-cell-label"> (changed from the list)</span>
                        </span>
                      </td>
                      <td role="cell" className="catalogue-table__num">
                        <label className="catalogue-edit-field">
                          <span className="catalogue-edit-field__label">Selling price (₹)</span>
                          <input
                            ref={priceEditRef}
                            className="input input--grid"
                            type="number"
                            step="0.01"
                            min="0"
                            value={editValues.selling_price}
                            aria-label="Selling price"
                            onChange={(e) =>
                              onEditChange({ ...editValues, selling_price: e.target.value })
                            }
                          />
                        </label>
                      </td>
                      <td role="cell" className="catalogue-table__num catalogue-table__col--secondary">
                        <input
                          className="input input--grid"
                          type="number"
                          step="0.01"
                          min="0"
                          value={editValues.purchase_price}
                          aria-label="Purchase price"
                          onChange={(e) =>
                            onEditChange({ ...editValues, purchase_price: e.target.value })
                          }
                        />
                      </td>
                      <td role="cell" className="catalogue-table__num catalogue-table__col--secondary">
                        <input
                          className="input input--grid"
                          type="number"
                          step={row.allow_decimal ? '0.001' : '1'}
                          min="0"
                          value={editValues.reorder_level}
                          aria-label="Reorder level"
                          onChange={(e) =>
                            onEditChange({ ...editValues, reorder_level: e.target.value })
                          }
                        />
                      </td>
                      <td role="cell" className="catalogue-table__num catalogue-table__col--secondary">
                        <input
                          className="input input--grid"
                          type="number"
                          step="0.01"
                          min="0"
                          max="100"
                          value={editValues.gst_rate}
                          aria-label="GST rate"
                          onChange={(e) =>
                            onEditChange({ ...editValues, gst_rate: e.target.value })
                          }
                        />
                      </td>
                      <td role="cell" className="catalogue-table__col--secondary">
                        <span className="table-subtext">{formatDate(row.last_sold_at)}</span>
                      </td>
                      <td role="cell">
                        <div className="catalogue-row__actions">
                          <button
                            type="button"
                            className={`button button--primary button--small${saving ? ' is-busy' : ''}`}
                            onClick={onSaveEdit}
                            disabled={saving}
                          >
                            <Check size={14} aria-hidden="true" />
                            {saving ? 'Saving…' : 'Save'}
                          </button>
                          <button
                            type="button"
                            className="button button--ghost button--small"
                            onClick={onCancelEdit}
                            disabled={saving}
                          >
                            Cancel
                          </button>
                        </div>
                        {rowError ? (
                          <p className="catalogue-row__error" role="alert">
                            {rowError}
                          </p>
                        ) : null}
                      </td>
                    </tr>
                  );
                }

                return (
                  <tr
                    key={row.id}
                    id={`catalogue-row-${row.id}`}
                    role="row"
                    className={deepLinkClass(
                      highlightId === row.id,
                      `catalogue-row${row.status === 'inactive' ? ' catalogue-row--inactive' : ''}`,
                    )}
                  >
                    <td role="cell">
                      <div className="catalogue-cell__product">
                        <NameButton row={row} onOpen={onOpenFullEdit} />
                        <span className="catalogue-cell__tags">
                          <span className="catalogue-sku">{row.sku}</span>
                          {/* The API calls this "inactive", but the flag behind
                              it is maintain_inventory — a service is not a
                              disabled product, it is one nobody counts. */}
                          {row.status === 'inactive' ? (
                            <span className="status-chip status-chip--paused">Not stocked</span>
                          ) : null}
                          {row.track_serials ? (
                            <span className="status-chip" title="Stock is tracked per unit">
                              Serialised
                            </span>
                          ) : null}
                          {row.is_producable ? (
                            <span className="status-chip">Made in-house</span>
                          ) : null}
                        </span>
                      </div>
                    </td>

                    <td role="cell" className="catalogue-table__num catalogue-table__stock">
                      {row.maintain_inventory ? (
                        <button
                          type="button"
                          className={`catalogue-stock${low ? ' catalogue-stock--low' : ''}`}
                          onClick={() => onAdjustStock(row)}
                          title={`Adjust stock for ${row.name}`}
                          /* The button's content is a bare quantity, so without
                             this its accessible name is "25 Pieces" — a number
                             with no verb, and unaddressable by role and name. */
                          aria-label={`Adjust stock for ${row.name}, currently ${formatQuantity(
                            row.current_stock,
                            row.allow_decimal,
                          )} ${row.unit}${low ? ', low' : ''}`}
                        >
                          <span className="catalogue-cell-label">Stock</span>
                          <span className="catalogue-stock__value">
                            {formatQuantity(row.current_stock, row.allow_decimal)}
                          </span>
                          <span className="catalogue-stock__unit">{row.unit}</span>
                          {low ? <span className="catalogue-stock__flag">Low</span> : null}
                        </button>
                      ) : (
                        <TurnOnStockButton row={row} onOpen={onOpenFullEdit} />
                      )}
                    </td>

                    <td role="cell" className="catalogue-table__num catalogue-table__figure">
                      <PriceButton
                        row={row}
                        amount={formatCurrency(row.selling_price, currencyCode)}
                        onStartEdit={onStartEdit}
                      />
                    </td>
                    <td role="cell" className="catalogue-table__num catalogue-table__col--secondary">
                      {formatCurrency(row.purchase_price, currencyCode)}
                    </td>
                    <td role="cell" className="catalogue-table__num catalogue-table__col--secondary">
                      {row.reorder_level > 0
                        ? formatQuantity(row.reorder_level, row.allow_decimal)
                        : '—'}
                    </td>
                    <td role="cell" className="catalogue-table__num catalogue-table__col--secondary">
                      {row.gst_rate}%
                    </td>
                    <td role="cell" className="catalogue-table__col--secondary">
                      <span className="table-subtext">{formatDate(row.last_sold_at)}</span>
                    </td>

                    <td role="cell">
                      <div className="catalogue-row__actions">
                        <button
                          type="button"
                          className="button button--ghost button--icon"
                          onClick={() => onStartEdit(row)}
                          title={`Quick edit ${row.name}`}
                          aria-label={`Quick edit ${row.name}`}
                        >
                          <Pencil size={16} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className="button button--ghost button--icon"
                          onClick={() => onOpenFullEdit(row)}
                          title={`All settings for ${row.name}`}
                          aria-label={`All settings for ${row.name}`}
                        >
                          <SlidersHorizontal size={16} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className="button button--ghost button--icon"
                          onClick={() => onDuplicate(row)}
                          title={`Duplicate ${row.name}`}
                          aria-label={`Duplicate ${row.name}`}
                        >
                          <Copy size={16} aria-hidden="true" />
                        </button>
                        {row.track_serials ? (
                          <button
                            type="button"
                            className="button button--ghost button--icon"
                            onClick={() => onOpenSerials(row)}
                            title={`Serial numbers for ${row.name}`}
                            aria-label={`Serial numbers for ${row.name}`}
                          >
                            <ScanBarcode size={16} aria-hidden="true" />
                          </button>
                        ) : null}
                        {row.is_producable ? (
                          <button
                            type="button"
                            className="button button--ghost button--icon"
                            onClick={() => onConfigureBom(row)}
                            title={`Bill of materials for ${row.name}`}
                            aria-label={`Bill of materials for ${row.name}`}
                          >
                            <Factory size={16} aria-hidden="true" />
                          </button>
                        ) : null}
                        <PublishToMarketplaceButton
                          productId={row.id}
                          productName={row.name}
                          quantity={row.current_stock}
                          variant="icon"
                        />
                        <button
                          type="button"
                          className="button button--danger button--icon"
                          onClick={() => onDelete(row)}
                          title={`Delete ${row.name}`}
                          aria-label={`Delete ${row.name}`}
                        >
                          <Trash2 size={16} aria-hidden="true" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
        </tbody>
      </table>
    </div>
  );
}

/*
 * The three cells that used to be dead text. None of them edits in place: the
 * price starts the row editor, the other two open the full form. They are
 * exported, and hook-free, so a test can read their markup and call their
 * handlers without a DOM.
 */

/** The selling price. Opens the row editor with the amount selected. */
export function PriceButton({
  row,
  amount,
  onStartEdit,
}: {
  row: CatalogueRow;
  amount: string;
  onStartEdit: (row: CatalogueRow, field?: RowEditField) => void;
}): ReactElement {
  return (
    <button
      type="button"
      className="catalogue-cell-button catalogue-price-button"
      onClick={() => onStartEdit(row, 'selling_price')}
      aria-label={`Edit selling price for ${row.name}, currently ${amount}`}
    >
      <span className="catalogue-cell-label">Price</span>
      <span>{amount}</span>
      <Pencil size={14} className="catalogue-price-button__pencil" aria-hidden="true" />
    </button>
  );
}

/** "Not tracked": a product nobody counts. Opens the full form at the stock checkbox. */
export function TurnOnStockButton({
  row,
  onOpen,
}: {
  row: CatalogueRow;
  onOpen: (row: CatalogueRow, focus?: 'stock') => void;
}): ReactElement {
  return (
    <button
      type="button"
      className="catalogue-cell-button catalogue-turn-on"
      onClick={() => onOpen(row, 'stock')}
      aria-label={`Turn on stock counting for ${row.name}`}
    >
      Not tracked · <strong>Turn on</strong>
    </button>
  );
}

/** The product name. Opens the full form, the same as All settings. */
export function NameButton({
  row,
  onOpen,
}: {
  row: CatalogueRow;
  onOpen: (row: CatalogueRow) => void;
}): ReactElement {
  return (
    <button type="button" className="catalogue-cell__name" onClick={() => onOpen(row)}>
      {row.name}
    </button>
  );
}
