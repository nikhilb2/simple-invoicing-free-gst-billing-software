import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Download, FileText, Plus, Upload } from 'lucide-react';
import api, { getApiErrorCode, getApiErrorMessage } from '../api/client';
import StatusToasts from '../components/StatusToasts';
import ConfirmDialog from '../components/ConfirmDialog';
import EmptyState from '../components/EmptyState';
import LoadingState from '../components/LoadingState';
import Pagination from '../components/Pagination';
import Tabs, { TabPanel } from '../components/Tabs';
import SearchInput from '../components/SearchInput';
import BOMConfigModal from '../components/BOMConfigModal';
import SerialBackfillModal from '../components/SerialBackfillModal';
import useDebouncedValue from '../hooks/useDebouncedValue';
import { numericParam, useDeepLinkScroll } from '../utils/deepLink';
import { parseRowEdit } from '../utils/catalogueRowEdit';
import { isNoAnswerError, SAVE_FAILED_MESSAGE } from '../utils/saveFeedback';
import { scanCode } from '../features/serials/api';
import type { CompanyProfile, Product, ProductCreate } from '../types/api';
import CatalogueTable from './catalogue/CatalogueTable';
import ProductFormModal from './catalogue/ProductFormModal';
import type { BackfillTarget } from './catalogue/ProductFormModal';
import StockAdjustModal from './catalogue/StockAdjustModal';
import SerialHistoryDrawer from './catalogue/SerialHistoryDrawer';
import BulkUpdateModal from './catalogue/BulkUpdateModal';
import ImportModal from './catalogue/ImportModal';
import { exportCatalogueCsv, exportCataloguePdf } from './catalogue/exports';
import { isLowStock, isSerialFilter, rowEditFrom } from './catalogue/types';
import { wantsNewMadeInHouse } from './catalogue/newProductLink';
import type { RowEditField } from './catalogue/types';
import { pageAfterOutOfRange } from '../utils/pagination';
import type {
  CatalogueRow,
  PaginatedCatalogue,
  RowEdit,
  SerialFilter,
  SortKey,
  SortOrder,
} from './catalogue/types';

/**
 * The catalogue.
 *
 * This replaces /products, /inventory and /products-inventory, which were three
 * views of one record — `inventory.product_id` is UNIQUE, so stock is a column
 * on a product, not a separate entity. Three sidebar entries for one thing meant
 * the answer to "where do I change a price?" was "it depends", and the third
 * page was a superset of neither of the other two.
 *
 * The views below are filters over one list, not separate pages, so a product
 * and its stock are never more than a tab apart.
 */

const PAGE_SIZE = 25;

const VIEWS = [
  { id: 'all', label: 'All items' },
  { id: 'low', label: 'Low stock' },
  { id: 'inactive', label: 'Not stocked' },
] as const;

type ViewId = (typeof VIEWS)[number]['id'];

function isViewId(value: string | null): value is ViewId {
  return value === 'all' || value === 'low' || value === 'inactive';
}

export default function CataloguePage() {
  const [searchParams, setSearchParams] = useSearchParams();

  // Filters live in the URL. The old grid held them in component state, so a
  // refresh or a browser Back silently reset the view you had built.
  const view: ViewId = isViewId(searchParams.get('view')) ? (searchParams.get('view') as ViewId) : 'all';
  const search = searchParams.get('q') ?? '';
  // Serial tracking is orthogonal to the views above — "low stock" and
  // "serial-tracked" is a question worth asking — so it is its own param
  // rather than a fourth tab.
  const serials: SerialFilter = isSerialFilter(searchParams.get('serials'))
    ? (searchParams.get('serials') as SerialFilter)
    : '';
  const sortBy = (searchParams.get('sort') as SortKey) || 'name';
  const sortOrder: SortOrder = searchParams.get('dir') === 'desc' ? 'desc' : 'asc';
  const page = Math.max(1, Number(searchParams.get('page') ?? '1') || 1);

  const debouncedSearch = useDebouncedValue(search, 300);

  const [rows, setRows] = useState<CatalogueRow[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  // A refetch after a change: the rows on screen stay until the new ones arrive.
  const [refreshing, setRefreshing] = useState(false);
  const [company, setCompany] = useState<CompanyProfile | null>(null);
  const [error, setError] = useState('');
  // Set with the "on bills" refusal; the button shows only while that message is on screen.
  const [billsRefusal, setBillsRefusal] = useState<{ message: string; productId: number } | null>(null);
  const navigate = useNavigate();
  const [success, setSuccess] = useState('');
  const [loadFailed, setLoadFailed] = useState(false);

  const [editingId, setEditingId] = useState<number | null>(null);
  const [editValues, setEditValues] = useState<RowEdit | null>(null);
  const [savingId, setSavingId] = useState<number | null>(null);
  const [rowError, setRowError] = useState('');

  const [formRow, setFormRow] = useState<CatalogueRow | null>(null);
  const [formTemplate, setFormTemplate] = useState<CatalogueRow | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [formProducable, setFormProducable] = useState(false);
  // Set when a cell ("Turn on") opened the form to land on one control.
  const [formFocus, setFormFocus] = useState<'stock' | null>(null);
  const [editFocus, setEditFocus] = useState<RowEditField>('name');
  const [adjustRow, setAdjustRow] = useState<CatalogueRow | null>(null);
  const [serialsRow, setSerialsRow] = useState<CatalogueRow | null>(null);
  const [bomTarget, setBomTarget] = useState<{ id: number; name: string } | null>(null);
  const [backfill, setBackfill] = useState<{ product: BackfillTarget; payload: ProductCreate } | null>(
    null,
  );
  const [importOpen, setImportOpen] = useState(false);
  const [bulkUpdateOpen, setBulkUpdateOpen] = useState(false);
  // Items in the whole catalogue, asked when Bulk update opens: the list's own total follows its filters.
  const [bulkCount, setBulkCount] = useState<number | null>(null);
  const [deleteRow, setDeleteRow] = useState<CatalogueRow | null>(null);
  const [exporting, setExporting] = useState<'csv' | 'pdf' | null>(null);

  const [highlightId, setHighlightId] = useState<number | null>(null);
  /* A scanned-code link names one unit, so its drawer opens pre-filtered to it. */
  const [deepLinkSerials, setDeepLinkSerials] = useState<{ productId: number; serial: string } | null>(
    null,
  );
  const deepLinkHandled = useRef(false);
  const newParamHandled = useRef(false);

  /* A stale response must never overwrite a fresher one: without this guard,
     typing fast lets an early request land last and repopulate the list with
     results for a search the user has already moved past. */
  const latestRequest = useRef(0);

  const statusFilter = view === 'inactive' ? 'inactive' : '';
  const lowStock = view === 'low';

  const loadData = useCallback(async (keepRows = false) => {
    const requestId = latestRequest.current + 1;
    latestRequest.current = requestId;
    if (keepRows) {
      setRefreshing(true);
    } else {
      setRefreshing(false);
      setLoading(true);
    }

    try {
      const response = await api.get<PaginatedCatalogue>('/products/with-inventory', {
        params: {
          page,
          page_size: PAGE_SIZE,
          search: debouncedSearch,
          status: statusFilter,
          low_stock: lowStock,
          serials,
          sort_by: sortBy,
          sort_order: sortOrder,
        },
      });
      if (latestRequest.current !== requestId) return;

      const lastPage = pageAfterOutOfRange(page, response.data.total_pages);
      if (lastPage !== null) {
        setParams({ page: lastPage === 1 ? null : String(lastPage) });
        return;
      }

      setRows(response.data.items);
      setTotal(response.data.total);
      setTotalPages(response.data.total_pages);
      setLoadFailed(false);
    } catch {
      if (latestRequest.current !== requestId) return;
      setRows([]);
      setTotal(0);
      // Distinguished from an empty catalogue: the old pages showed the
      // "add your first product" onboarding CTA to users whose fetch had failed.
      setLoadFailed(true);
    } finally {
      if (latestRequest.current === requestId) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [page, debouncedSearch, statusFilter, lowStock, serials, sortBy, sortOrder]);

  /* A refetch after a save or delete asks for the next render's list rather
     than calling loadData itself. The handler that awaited the request holds
     the loadData of the render it started in, so a search typed (or a 300 ms
     debounce that landed) while the request was out would be thrown away: the
     stale filters went out last, won the guard above and replaced the search
     results with the old filters' list (often the unfiltered first page),
     under a box still showing the new search. Bumping this runs the effect
     below with the filters on screen. */
  const [reloadToken, bumpReload] = useReducer((token: number) => token + 1, 0);
  /* A reload after a change keeps the old rows on screen (no skeleton swap, so
     no flash and no jump to the top); a filter change still shows the skeleton. */
  const keepRowsOnReload = useRef(false);
  const reloadData = useCallback(() => {
    keepRowsOnReload.current = true;
    setRefreshing(true);
    bumpReload();
  }, []);

  useEffect(() => {
    const keepRows = keepRowsOnReload.current;
    keepRowsOnReload.current = false;
    void loadData(keepRows);
  }, [loadData, reloadToken]);

  // The company profile only supplies the currency symbol and never changes
  // between pages, so it is fetched once rather than on every keystroke.
  useEffect(() => {
    api
      .get<CompanyProfile>('/company/')
      .then((response) => setCompany(response.data))
      .catch(() => setCompany(null));
  }, []);

  /* Whether the company counts stock for any product, which sets the default
     for a new one (#983). Asked again whenever the product count changes, so
     the first counted product turns the default on for the next. */
  const [countsStock, setCountsStock] = useState<boolean | undefined>(undefined);
  useEffect(() => {
    api
      .get<PaginatedCatalogue>('/products/with-inventory', { params: { status: 'active', page_size: 1 } })
      .then((response) => setCountsStock(response.data.total > 0))
      .catch(() => setCountsStock(undefined));
  }, [total]);

  const currencyCode = company?.currency_code || 'INR';

  async function openBulkUpdate() {
    try {
      const response = await api.get<PaginatedCatalogue>('/products/with-inventory', { params: { page_size: 1 } });
      setBulkCount(response.data.total);
    } catch {
      setBulkCount(null);
    }
    setBulkUpdateOpen(true);
  }

  function setParams(next: Record<string, string | null>) {
    const params = new URLSearchParams(searchParams);
    Object.entries(next).forEach(([key, value]) => {
      if (value === null || value === '') params.delete(key);
      else params.set(key, value);
    });
    setSearchParams(params, { replace: true });
  }

  function changeView(nextView: ViewId) {
    setParams({ view: nextView === 'all' ? null : nextView, page: null });
  }

  function changeSearch(value: string) {
    setParams({ q: value || null, page: null });
  }

  function changeSerials(value: SerialFilter) {
    setParams({ serials: value || null, page: null });
  }

  function handleSort(key: SortKey) {
    if (sortBy === key) {
      setParams({ dir: sortOrder === 'asc' ? 'desc' : 'asc' });
    } else {
      setParams({ sort: key, dir: 'asc', page: null });
    }
  }

  /* Produce items links here with ?new=made-in-house: open Add a product once
     with the in-house option ticked, then strip the param so reload/Back don't
     reopen the dialog. */
  const openNewMadeInHouse = wantsNewMadeInHouse(searchParams);
  useEffect(() => {
    if (!openNewMadeInHouse) {
      newParamHandled.current = false;
      return;
    }
    if (newParamHandled.current) return;
    newParamHandled.current = true;
    setFormRow(null);
    setFormTemplate(null);
    setFormFocus(null);
    setFormProducable(true);
    setFormOpen(true);
    setParams({ new: null });
    // setParams is recreated on each render; newParamHandled prevents re-entry.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openNewMadeInHouse]);

  /* A deep link from an MCP citation names one product, so the list has to move
     onto it: the filters are cleared and the row is flagged. Runs once — after
     that the user owns the view. */
  const deepLinkProductId = numericParam(searchParams, 'product_id');
  const deepLinkSerial = searchParams.get('serial');

  useEffect(() => {
    if (deepLinkHandled.current) return;
    if (deepLinkProductId === null && !deepLinkSerial) return;
    deepLinkHandled.current = true;

    async function resolveDeepLink() {
      try {
        if (deepLinkSerial) {
          const lookup = await scanCode(deepLinkSerial);
          if (!lookup.found) {
            setError(lookup.detail);
            return;
          }
          const product =
            lookup.result.kind === 'serial' ? lookup.result.serial.product : lookup.result.product;
          // Searching the SKU leaves the linked row as the only result, so the
          // citation lands on the record rather than somewhere on page 7.
          setHighlightId(product.id);
          setDeepLinkSerials({ productId: product.id, serial: deepLinkSerial });
          // `serials` clears too: a link that names one unit must not land on
          // a list still filtered to the other kind of product.
          setParams({ q: product.sku, view: null, serials: null, page: null, serial: null });
          return;
        }

        if (deepLinkProductId !== null) {
          const response = await api.get<Product>(`/products/${deepLinkProductId}`);
          setHighlightId(response.data.id);
          setParams({ q: response.data.sku, view: null, serials: null, page: null, product_id: null });
        }
      } catch (err) {
        setError(
          getApiErrorMessage(err, 'That link points to a record we could not find in this company'),
        );
      }
    }

    void resolveDeepLink();
    // Intentionally runs on mount only; the ref makes re-entry a no-op.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useDeepLinkScroll(highlightId !== null ? `catalogue-row-${highlightId}` : null, !loading);

  /* The scanned unit's row only exists after the SKU search lands, so the drawer
     waits for it rather than opening on an id it cannot render. */
  useEffect(() => {
    if (!deepLinkSerials) return;
    const match = rows.find((row) => row.id === deepLinkSerials.productId);
    if (match) setSerialsRow(match);
  }, [deepLinkSerials, rows]);

  const lowStockCount = useMemo(() => rows.filter(isLowStock).length, [rows]);

  function startEdit(row: CatalogueRow, field: RowEditField = 'name') {
    setRowError('');
    setEditFocus(field);
    setEditingId(row.id);
    setEditValues(rowEditFrom(row));
  }

  function cancelEdit() {
    setEditingId(null);
    setEditValues(null);
    setRowError('');
  }

  async function saveEdit() {
    if (editingId === null || !editValues) return;

    const parsed = parseRowEdit(editValues);
    if (!parsed.ok) {
      setRowError(parsed.error);
      return;
    }

    try {
      setSavingId(editingId);
      setRowError('');
      // current_stock is deliberately absent: stock moves only through the
      // audited adjustment flow, so a row edit can never overwrite it.
      const saved = await api.put<{ hsn_warning?: string | null }>(`/products/${editingId}/with-inventory`, parsed.value);
      setSuccess(`${editValues.name.trim()} saved.${saved.data.hsn_warning ? ` ${saved.data.hsn_warning}` : ''}`);
      cancelEdit();
      reloadData();
    } catch (err) {
      // No answer at all: the app's standard line, not axios's "Network Error".
      setRowError(
        isNoAnswerError(err) ? SAVE_FAILED_MESSAGE : getApiErrorMessage(err, 'Unable to save this row'),
      );
    } finally {
      setSavingId(null);
    }
  }

  async function confirmDelete() {
    if (!deleteRow) return;
    const target = deleteRow;
    setDeleteRow(null);
    try {
      await api.delete(`/products/${target.id}`);
      setSuccess(`${target.name} deleted.`);
      reloadData();
    } catch (err) {
      const message = getApiErrorMessage(err, 'Unable to delete this product');
      setBillsRefusal(getApiErrorCode(err) === 'product_on_bills' ? { message, productId: target.id } : null);
      setError(message);
    }
  }

  function seeTheBills(productId: number) {
    setError('');
    navigate(`/invoices-view?product_id=${productId}`);
  }

  async function runExport(kind: 'csv' | 'pdf') {
    const filters = {
      search,
      status: statusFilter as '' | 'active' | 'inactive',
      lowStock,
      serials,
      sortBy,
      sortOrder,
    };
    try {
      setExporting(kind);
      if (kind === 'csv') {
        await exportCatalogueCsv(filters);
        setSuccess('CSV exported for the current view.');
      } else {
        await exportCataloguePdf(filters, currencyCode);
        setSuccess('Report opened for printing.');
      }
    } catch (err) {
      setError(getApiErrorMessage(err, `Unable to export the ${kind.toUpperCase()}`));
    } finally {
      setExporting(null);
    }
  }

  const rangeStart = (page - 1) * PAGE_SIZE + 1;
  const rangeEnd = Math.min(page * PAGE_SIZE, total);
  const filtersActive = Boolean(search) || view !== 'all' || serials !== '';

  /* A filtered-to-nothing list has to name the filter that emptied it —
     "No products match this view" reads as an empty catalogue. */
  const emptyMessage =
    serials === 'tracked'
      ? 'No serial-tracked products match this view.'
      : serials === 'untracked'
        ? 'No products without serial tracking match this view.'
        : 'No products match this view.';

  return (
    <div className="page-grid">
      <section className="page-hero">
        <div>
          <p className="eyebrow">Catalogue</p>
          <h1 className="page-title">Products &amp; Stock</h1>
          <p className="section-copy">
            Every product you sell, with what is on the shelf. Prices edit in the row; stock moves
            through an audited adjustment.
          </p>
        </div>
        <div className="page-hero__actions">
          {!loading && total > 0 ? (
            <span className="status-chip">
              {total} {total === 1 ? 'product' : 'products'}
            </span>
          ) : null}
          {!loading && lowStockCount > 0 && view !== 'low' ? (
            <button
              type="button"
              className="status-chip status-chip--warning catalogue-low-chip"
              onClick={() => changeView('low')}
              title="Show only low-stock items"
            >
              {lowStockCount} low on this page
            </button>
          ) : null}
          <button
            type="button"
            className="button button--primary"
            onClick={() => {
              setFormRow(null);
              setFormTemplate(null);
              setFormFocus(null);
              setFormProducable(false);
              setFormOpen(true);
            }}
          >
            <Plus size={16} aria-hidden="true" />
            New product
          </button>
        </div>
      </section>

      <StatusToasts
        error={error}
        success={success}
        onClearError={() => setError('')}
        onClearSuccess={() => setSuccess('')}
        // The delete refusals are long; they stay until the owner closes them.
        errorDurationMs={null}
        errorAction={
          billsRefusal && billsRefusal.message === error
            ? { label: 'See the bills', onClick: () => seeTheBills(billsRefusal.productId) }
            : undefined
        }
      />

      <section className="content-grid content-grid--single">
        <article className="panel stack catalogue-panel">
          <div className="panel__header">
            <div>
              <p className="eyebrow">Registry</p>
              <h2 className="nav-panel__title">Catalogue</h2>
            </div>
            <div className="button-row">
              <button
                type="button"
                className={`button button--ghost button--small${exporting === 'csv' ? ' is-busy' : ''}`}
                onClick={() => void runExport('csv')}
                disabled={exporting !== null}
              >
                <Download size={15} aria-hidden="true" />
                CSV
              </button>
              <button
                type="button"
                className={`button button--ghost button--small${exporting === 'pdf' ? ' is-busy' : ''}`}
                onClick={() => void runExport('pdf')}
                disabled={exporting !== null}
              >
                <FileText size={15} aria-hidden="true" />
                Report
              </button>
              <button type="button" className="button button--ghost button--small"
                onClick={() => void openBulkUpdate()}>
                Bulk update
              </button>
              <button
                type="button"
                className="button button--ghost button--small"
                onClick={() => setImportOpen(true)}
              >
                <Upload size={15} aria-hidden="true" />
                Import
              </button>
            </div>
          </div>

          <Tabs tabs={VIEWS.map((v) => ({ id: v.id, label: v.label }))} value={view} onChange={changeView} label="Catalogue views" />

          <TabPanel id={view} className="stack">
            <div className="catalogue-toolbar">
              <SearchInput
                id="catalogue-search"
                wrapperClassName="catalogue-search"
                inputClassName="input catalogue-search__input"
                iconClassName="catalogue-search__icon"
                clearClassName="catalogue-search__clear"
                label="Search the catalogue"
                placeholder="Search by name, SKU or serial..."
                value={search}
                onChange={changeSearch}
              />
              <label className="catalogue-filter">
                <span className="catalogue-filter__label">Serials</span>
                {/* A select, not a second tab bar: three more segmented buttons
                    beside the view tabs would read as three more views, and a
                    native select carries its own keyboard behaviour and label. */}
                <select
                  className={`select catalogue-filter__select${serials ? ' catalogue-filter__select--on' : ''}`}
                  value={serials}
                  onChange={(e) => changeSerials(e.target.value as SerialFilter)}
                >
                  <option value="">All products</option>
                  <option value="tracked">Serial-tracked</option>
                  <option value="untracked">Not serial-tracked</option>
                </select>
              </label>
              {!loading && total > 0 ? (
                <p className="catalogue-toolbar__count">
                  Showing{' '}
                  <strong>
                    {rangeStart}–{rangeEnd}
                  </strong>{' '}
                  of {total}
                </p>
              ) : null}
            </div>

            <p className="muted-text catalogue-scroll-hint">
              Swipe the list sideways to see price, stock and actions →
            </p>

            {loading ? (
              <LoadingState message="Loading the catalogue..." />
            ) : null}

            {!loading && loadFailed ? (
              <EmptyState
                message="The catalogue could not be loaded. Check your internet and try again."
                action={{ label: 'Try again', onClick: () => void loadData() }}
              />
            ) : null}

            {!loading && !loadFailed && rows.length === 0 && filtersActive ? (
              <EmptyState
                message={emptyMessage}
                action={{
                  label: 'Clear filters',
                  onClick: () => setParams({ q: null, view: null, serials: null, page: null }),
                }}
              />
            ) : null}

            {!loading && !loadFailed && rows.length === 0 && !filtersActive ? (
              <EmptyState
                message="No products yet. Add your first one to start invoicing and tracking stock."
                action={{
                  label: 'Add first product',
                  onClick: () => {
                    setFormRow(null);
                    setFormTemplate(null);
                    setFormFocus(null);
                    setFormProducable(false);
                    setFormOpen(true);
                  },
                }}
              />
            ) : null}

            {loading || rows.length > 0 ? (
              <CatalogueTable
                rows={rows}
                loading={loading}
                refreshing={refreshing}
                currencyCode={currencyCode}
                sortBy={sortBy}
                sortOrder={sortOrder}
                onSort={handleSort}
                highlightId={highlightId}
                editingId={editingId}
                editValues={editValues}
                savingId={savingId}
                rowError={rowError}
                onEditChange={setEditValues}
                onStartEdit={startEdit}
                onCancelEdit={cancelEdit}
                onSaveEdit={() => void saveEdit()}
                onAdjustStock={setAdjustRow}
                onOpenSerials={setSerialsRow}
                onConfigureBom={(row) => setBomTarget({ id: row.id, name: row.name })}
                editFocus={editFocus}
                onOpenFullEdit={(row, focus) => {
                  setFormRow(row);
                  setFormTemplate(null);
                  setFormFocus(focus ?? null);
                  setFormProducable(false);
                  setFormOpen(true);
                }}
                onDuplicate={(row) => {
                  setFormRow(null);
                  setFormTemplate(row);
                  setFormFocus(null);
                  setFormProducable(false);
                  setFormOpen(true);
                }}
                onDelete={setDeleteRow}
              />
            ) : null}

            {!loading && !loadFailed ? (
              <Pagination
                page={page}
                totalPages={totalPages}
                total={total}
                pageSize={PAGE_SIZE}
                itemLabel="products"
                onPageChange={(next) => setParams({ page: next === 1 ? null : String(next) })}
              />
            ) : null}
          </TabPanel>
        </article>
      </section>

      {formOpen ? (
        <ProductFormModal
          row={formRow}
          template={formTemplate}
          initialProducable={formProducable}
          initialFocus={formFocus}
          countsStock={countsStock}
          onCancel={(changed) => {
            setFormOpen(false);
            // The product saved before the stock step failed: the row has changed.
            if (changed) reloadData();
          }}
          onSaved={(message, created) => {
            setFormOpen(false);
            reloadData();
            if (created?.is_producable) {
              setSuccess(`${created.name} saved. Now add the parts it uses.`);
              setBomTarget({ id: created.id, name: created.name });
              return;
            }
            setSuccess(message);
          }}
          onNeedsSerialBackfill={(product, payload) => {
            setFormOpen(false);
            setBackfill({ product, payload });
          }}
          onConfigureBom={(id, name) => {
            setFormOpen(false);
            setBomTarget({ id, name });
          }}
        />
      ) : null}

      {adjustRow ? (
        <StockAdjustModal
          row={adjustRow}
          onCancel={() => setAdjustRow(null)}
          onAdjusted={(message) => {
            setAdjustRow(null);
            setSuccess(message);
            reloadData();
          }}
        />
      ) : null}

      {serialsRow ? (
        <SerialHistoryDrawer
          row={serialsRow}
          initialSearch={
            deepLinkSerials?.productId === serialsRow.id ? deepLinkSerials.serial : undefined
          }
          onClose={() => {
            setSerialsRow(null);
            setDeepLinkSerials(null);
          }}
        />
      ) : null}

      {bomTarget ? (
        <BOMConfigModal
          productId={bomTarget.id}
          productName={bomTarget.name}
          onClose={() => setBomTarget(null)}
        />
      ) : null}

      {backfill ? (
        <SerialBackfillModal
          productId={backfill.product.id}
          productName={backfill.product.name}
          productSku={backfill.product.sku}
          payload={backfill.payload}
          onSaved={(message) => {
            setBackfill(null);
            setSuccess(message);
            reloadData();
          }}
          onCancel={() => setBackfill(null)}
        />
      ) : null}

      {bulkUpdateOpen && (
        <BulkUpdateModal
          productCount={bulkCount}
          onOpenImport={() => {
            setBulkUpdateOpen(false);
            setImportOpen(true);
          }}
          onClose={() => setBulkUpdateOpen(false)}
          onSaved={(count) => {
            setBulkUpdateOpen(false);
            setSuccess(count === 1 ? '1 product updated.' : count + ' products updated.');
            reloadData();
          }}
        />
      )}

      {importOpen ? (
        <ImportModal
          onClose={() => setImportOpen(false)}
          onImported={() => {
            setSuccess('Catalogue imported.');
            reloadData();
          }}
        />
      ) : null}

      {deleteRow ? (
        <ConfirmDialog
          title="Delete product"
          message={`Delete ${deleteRow.name} (${deleteRow.sku})? This cannot be undone.`}
          confirmText="Delete"
          danger
          onConfirm={() => void confirmDelete()}
          onCancel={() => setDeleteRow(null)}
        />
      ) : null}
    </div>
  );
}
