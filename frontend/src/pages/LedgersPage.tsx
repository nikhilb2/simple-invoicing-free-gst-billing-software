import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  BadgeCheck,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  Globe,
  Landmark,
  Mail,
  MapPin,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import api, { getApiErrorMessage } from '../api/client';
import useDebouncedValue from '../hooks/useDebouncedValue';
import StatusToasts from '../components/StatusToasts';
import type {
  CompanyProfile,
  Ledger,
  LedgerDeletePreview,
  LedgerDeleteWithEntriesResult,
  PaginatedLedgers,
} from '../types/api';
import formatCurrency, { plural } from '../utils/formatting';
import ConfirmDialog from '../components/ConfirmDialog';
import LedgerDeleteDialog from '../components/LedgerDeleteDialog';
import { useAuth } from '../context/AuthContext';
import { ledgerDeletedMessage } from '../utils/ledgerDeletion';
import LedgerCardPhoneChips from '../components/LedgerCardPhoneChips';
import EmptyState from '../components/EmptyState';
import { LEDGERS_EMPTY } from '../utils/salesEmptyMessages';
import LoadingState from '../components/LoadingState';
import { LoadFailed, LoadFailedPanel } from '../components/LoadFailed';
import { useLoadStatus } from '../hooks/useLoadStatus';
import { loadView } from '../utils/loadStatus';
import PageSizeSelect, { readStoredPageSize, storePageSize } from '../components/PageSizeSelect';
import SearchInput from '../components/SearchInput';
import { exportLedgersCsv } from './ledgers/exports';
import { buildLedgerListParams, parseLedgerListFilters } from '../utils/ledgerListFilters';
import { pageAfterOutOfRange } from '../utils/pagination';

/** Monogram for the row avatar — first letters of the first two words. */
function ledgerInitials(name: string): string {
  const letters = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0])
    .join('');
  return (letters || name.slice(0, 1) || '?').toUpperCase();
}

/**
 * Avatar tint, 1..6. Derived from the name rather than the id so the same
 * ledger keeps its colour across pages, searches and re-seeds — the colour is
 * decoration, but a *stable* colour is what makes a long list scannable.
 */
function ledgerTone(name: string): number {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) hash = (hash * 31 + name.charCodeAt(i)) % 997;
  return (hash % 6) + 1;
}

/**
 * Which side a closing balance sits on, Tally-style: a positive (debit)
 * balance is receivable from the ledger, a negative one is payable to it.
 * Zero reads as debit so a settled ledger doesn't flip to "Cr".
 */
function balanceSide(balance: number): 'debit' | 'credit' {
  return balance < 0 ? 'credit' : 'debit';
}

const LEDGERS_INTRO =
  'Your customers and suppliers live here, one ledger each. Open a ledger to see what they owe you (or what you owe them), their invoices and payments.';

export default function LedgersPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [ledgers, setLedgers] = useState<Ledger[]>([]);
  const [company, setCompany] = useState<CompanyProfile | null>(null);
  const load = useLoadStatus();
  const { loading, failed, firstLoadFailed, reason } = loadView(load.state);
  const { start, succeed, fail } = load;
  // Set by a reload after a change (a delete): the rows stay on screen while it runs, and
  // if it fails the rows stay too, with only a toast (#1778).
  const keepRowsOnReload = useRef(false);
  const { isAdmin } = useAuth();
  const [deletingLedgerId, setDeletingLedgerId] = useState<number | null>(null);
  // The ledger whose delete was asked for, once its preview says what it holds.
  const [deleteTarget, setDeleteTarget] = useState<{ ledger: Ledger; preview: LedgerDeletePreview } | null>(null);
  const [deleteError, setDeleteError] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  // Search, sort and page live in the URL, like the Day Book page, so a
  // refresh, a back navigation or a shared link keeps the view. Deriving
  // them from the query string (rather than initialising state from it)
  // also makes back and forward update the list without a remount, and
  // keeps the search input a controlled input driven by the same value
  // the user just typed, so typing stays immediate with no cursor jump.
  const [searchParams, setSearchParams] = useSearchParams();
  const { search, sort, page } = parseLedgerListFilters(searchParams);

  // Replace, never push: typing must not stack a history entry per
  // keystroke, and a filter change should not trap Back behind every
  // nudge either. Changing search or sort resets to page 1, as before.
  function updateLedgerFilters(patch: { search?: string; sort?: string; page?: number }) {
    setSearchParams(
      buildLedgerListParams({ search, sort, page, ...patch }, searchParams),
      { replace: true },
    );
  }
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [pageSize, setPageSize] = useState(() => readStoredPageSize('ledgers-page-size'));
  const [exporting, setExporting] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [companyKey, setCompanyKey] = useState(0);
  const debouncedSearch = useDebouncedValue(search, 300);

  useEffect(() => {
    const state = location.state as { success?: string } | null;
    if (state?.success) {
      setSuccess(state.success);
      window.history.replaceState({}, '');
    }
  }, [location.state]);

  useEffect(() => {
    let cancelled = false;
    const keepRows = keepRowsOnReload.current;
    keepRowsOnReload.current = false;

    (async () => {
      try {
        start(keepRows);
        setError('');
        const res = await api.get<PaginatedLedgers>('/ledgers/', {
          params: { page, page_size: pageSize, search: debouncedSearch, sort },
        });
        if (cancelled) return;
        const lastPage = pageAfterOutOfRange(page, res.data.total_pages);
        if (lastPage !== null) {
          updateLedgerFilters({ page: lastPage });
          return;
        }
        setLedgers(res.data.items);
        setTotal(res.data.total);
        setTotalPages(res.data.total_pages);
        succeed();
      } catch (err) {
        if (cancelled) return;
        // The first load shows only the message, so no toast (#1778).
        setError(fail(err, 'Unable to load ledgers', keepRows) ?? '');
        if (!keepRows) {
          setLedgers([]);
          setTotal(0);
          setTotalPages(1);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [page, debouncedSearch, sort, pageSize, reloadKey, start, succeed, fail]);

  // Exports every ledger the current search and sort select, not just the
  // visible page: the export pages the list endpoint itself (see ledgers/exports).
  async function handleExportCsv() {
    try {
      setExporting(true);
      setError('');
      await exportLedgersCsv(search, sort);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Unable to export ledgers as CSV'));
    } finally {
      setExporting(false);
    }
  }

  function handlePageSizeChange(nextPageSize: number) {
    storePageSize('ledgers-page-size', nextPageSize);
    setPageSize(nextPageSize);
    updateLedgerFilters({ page: 1 });
  }

  // Currency is only needed to render balances; a failure here leaves the
  // default in place rather than blocking the registry.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await api.get<CompanyProfile>('/company/');
        if (!cancelled) setCompany(res.data);
      } catch {
        /* keep the default currency */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [companyKey]);

  // Ask first what the ledger holds: an empty one gets the plain confirm, one with
  // entries the warning that deleting cancels them (#1050).
  async function handleDeleteLedger(ledger: Ledger) {
    try {
      setDeletingLedgerId(ledger.id);
      setError('');
      setDeleteError('');
      const res = await api.get<LedgerDeletePreview>(`/ledgers/${ledger.id}/delete-preview`);
      setDeleteTarget({ ledger, preview: res.data });
    } catch (err) {
      setError(getApiErrorMessage(err, 'Unable to delete ledger'));
    } finally {
      setDeletingLedgerId(null);
    }
  }

  function cancelDeleteLedger() {
    if (deletingLedgerId !== null) return;
    setDeleteTarget(null);
    setDeleteError('');
  }

  function ledgerRemoved(ledgerId: number, message: string) {
    setDeleteTarget(null);
    setLedgers((current) => current.filter((l) => l.id !== ledgerId));
    setTotal((t) => t - 1);
    setSuccess(message);
    keepRowsOnReload.current = true;
    setReloadKey((k) => k + 1);
  }

  async function confirmDeleteLedger() {
    if (deleteTarget === null) return;
    const { ledger, preview } = deleteTarget;

    try {
      setDeletingLedgerId(ledger.id);
      setError('');
      setSuccess('');
      setDeleteError('');
      if (preview.has_entries) {
        const res = await api.post<LedgerDeleteWithEntriesResult>(`/ledgers/${ledger.id}/delete-with-entries`);
        ledgerRemoved(ledger.id, ledgerDeletedMessage(ledger.name, res.data.cancelled));
      } else {
        await api.delete(`/ledgers/${ledger.id}`);
        ledgerRemoved(ledger.id, 'Ledger deleted successfully.');
      }
    } catch (err) {
      const message = getApiErrorMessage(err, 'Unable to delete ledger');
      if (preview.has_entries) {
        // Shown in the dialog, beside the button: it names the document that refused.
        setDeleteError(message);
      } else {
        setDeleteTarget(null);
        setError(message);
      }
    } finally {
      setDeletingLedgerId(null);
    }
  }

  const activeCurrencyCode = company?.currency_code || 'INR';
  const rangeStart = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const rangeEnd = Math.min(page * pageSize, total);

  const retry = () => {
    setReloadKey((k) => k + 1);
    // The currency failed along with the list: ask for it again too (#1778).
    if (company === null) setCompanyKey((k) => k + 1);
  };

  // The first load failed: the title and the message, nothing to count, filter, export or create (#1778).
  if (firstLoadFailed) {
    return (
      <div className="page-grid">
        <section className="page-hero">
          <div>
            <p className="eyebrow">Ledgers</p>
            <h1 className="page-title">Ledger master</h1>
            <p className="section-copy">{LEDGERS_INTRO}</p>
          </div>
        </section>
        <StatusToasts error={error} success={success} onClearError={() => setError('')} onClearSuccess={() => setSuccess('')} />
        <LoadFailedPanel page="ledgers" reason={reason} onRetry={retry} />
      </div>
    );
  }

  return (
    <div className="page-grid">
      <section className="page-hero">
        <div>
          <p className="eyebrow">Ledgers</p>
          <h1 className="page-title">Ledger master</h1>
          <p className="section-copy">{LEDGERS_INTRO}</p>
        </div>
        <div className="page-hero__actions">
          {failed ? null : <div className="status-chip">{plural(total, 'ledger')} listed</div>}
          <button
            type="button"
            className="button button--secondary"
            disabled={exporting || total === 0}
            onClick={() => void handleExportCsv()}
            title="Export ledgers as CSV"
            aria-label="Export ledgers as CSV"
          >
            <Download size={16} />
            {exporting ? 'Exporting…' : 'Export CSV'}
          </button>
          <button
            className="button button--primary"
            onClick={() => navigate('/ledgers/new')}
            title="Create ledger"
            aria-label="Create ledger"
          >
            <Plus size={16} />
            Create ledger
          </button>
        </div>
      </section>

      <StatusToasts error={error} success={success} onClearError={() => setError('')} onClearSuccess={() => setSuccess('')} />

      <section className="content-grid content-grid--single">
        <article className="panel stack">
          <div className="panel__header">
            <div>
              <p className="eyebrow">Registry</p>
              <h2 className="nav-panel__title">All ledgers</h2>
            </div>
          </div>

          <div className="ledger-toolbar">
            <SearchInput
              id="ledger-search"
              wrapperClassName="ledger-search"
              inputClassName="input ledger-search__input"
              iconClassName="ledger-search__icon"
              clearClassName="ledger-search__clear"
              label="Search ledgers by name"
              placeholder="Search ledgers by name, GST or contact..."
              value={search}
              onChange={(value) => {
                updateLedgerFilters({ search: value, page: 1 });
              }}
            />
            <div>
              <label htmlFor="ledger-sort" className="sr-only">
                Sort ledgers
              </label>
              <select
                id="ledger-sort"
                className="input"
                aria-label="Sort ledgers"
                value={sort}
                onChange={(e) => {
                  updateLedgerFilters({ sort: e.target.value, page: 1 });
                }}
              >
                <option value="name">Name A to Z</option>
                <option value="-name">Name Z to A</option>
                <option value="newest">Newest first</option>
                <option value="balance_desc">Highest balance first</option>
              </select>
            </div>
            {!loading && !failed && total > 0 ? (
              <p className="ledger-toolbar__count">
                Showing <strong>{rangeStart}–{rangeEnd}</strong> of {total}
              </p>
            ) : null}
          </div>

          <div className="table-list ledger-list">
            {/* Standardized empty states for loading, empty registry, and search results */}
            {loading ? (
              <>
                <LoadingState message="Loading ledgers..." />
                {/* Skeleton rows keep the list's shape while it loads, so the panel
                    does not collapse and snap back once the data lands. */}
                <div className="ledger-skeletons" aria-hidden="true">
                  {[0, 1, 2, 3].map((i) => (
                    <div key={i} className="ledger-skeleton">
                      <span className="ledger-skeleton__avatar" />
                      <div className="ledger-skeleton__lines">
                        <span className="ledger-skeleton__line ledger-skeleton__line--title" />
                        <span className="ledger-skeleton__line" />
                        <span className="ledger-skeleton__line ledger-skeleton__line--short" />
                      </div>
                    </div>
                  ))}
                </div>
              </>
            ) : null}
            {failed ? <LoadFailed page="ledgers" reason={reason} onRetry={retry} /> : null}
            {!loading && !failed && ledgers.length === 0 && !search ? (
              <EmptyState
                title={LEDGERS_EMPTY.title}
                message={LEDGERS_EMPTY.line}
                action={(
                  <button type="button" className="button button--primary empty-state__cta" onClick={() => navigate('/ledgers/new')}>
                    {LEDGERS_EMPTY.button}
                  </button>
                )}
              />
            ) : null}
            {!loading && !failed && ledgers.length === 0 && search ? (
              <EmptyState message="No ledgers match your search." />
            ) : null}
            {!loading && !failed
              ? ledgers.map((ledger) => {
                  const hasBank = Boolean(ledger.bank_name || ledger.account_number || ledger.ifsc_code);
                  return (
                    <article key={ledger.id} className="table-row ledger-card">
                      <span className={`ledger-card__avatar ledger-card__avatar--${ledgerTone(ledger.name)}`} aria-hidden="true">
                        {ledgerInitials(ledger.name)}
                      </span>

                      <div className="table-row__meta ledger-card__body">
                        <div className="ledger-card__headline">
                          <button
                            type="button"
                            className="ledger-card__name"
                            onClick={() => navigate(`/ledgers/${ledger.id}`)}
                            title={`Open ledger ${ledger.name}`}
                          >
                            {ledger.name}
                          </button>
                          {ledger.gst ? (
                            <span className="ledger-chip ledger-chip--gst" title={`GSTIN ${ledger.gst}`}>
                              <BadgeCheck size={13} />
                              {ledger.gst}
                            </span>
                          ) : null}
                        </div>

                        {ledger.phone_number || ledger.email || ledger.website ? (
                          <div className="ledger-card__contacts">
                            {ledger.phone_number ? (
                              <LedgerCardPhoneChips phone={ledger.phone_number} />
                            ) : null}
                            {ledger.email ? (
                              <span className="ledger-chip">
                                <Mail size={13} />
                                {ledger.email}
                              </span>
                            ) : null}
                            {ledger.website ? (
                              <span className="ledger-chip">
                                <Globe size={13} />
                                {ledger.website}
                              </span>
                            ) : null}
                          </div>
                        ) : null}

                        {ledger.address ? (
                          <p className="ledger-card__address">
                            <MapPin size={13} aria-hidden="true" />
                            <span>{ledger.address}</span>
                          </p>
                        ) : null}

                        {hasBank ? (
                          <div className="ledger-card__bank">
                            <Landmark size={14} aria-hidden="true" />
                            <dl className="ledger-card__bank-facts">
                              {ledger.bank_name ? (
                                <div>
                                  <dt>Bank</dt>
                                  <dd>
                                    {ledger.bank_name}
                                    {ledger.branch_name ? ` · ${ledger.branch_name}` : ''}
                                  </dd>
                                </div>
                              ) : null}
                              {ledger.account_number ? (
                                <div>
                                  <dt>A/C</dt>
                                  <dd>{ledger.account_number}</dd>
                                </div>
                              ) : null}
                              {ledger.ifsc_code ? (
                                <div>
                                  <dt>IFSC</dt>
                                  <dd>{ledger.ifsc_code}</dd>
                                </div>
                              ) : null}
                            </dl>
                          </div>
                        ) : null}
                      </div>

                      <div className="ledger-card__aside">
                        <span className="ledger-card__id">#{ledger.id}</span>
                        {ledger.balance != null ? (
                          <div
                            className={`ledger-card__balance ledger-card__balance--${balanceSide(ledger.balance)}`}
                            title={`Closing balance ${formatCurrency(Math.abs(ledger.balance), activeCurrencyCode)} ${
                              balanceSide(ledger.balance) === 'debit' ? 'debit' : 'credit'
                            }`}
                          >
                            <span className="ledger-card__balance-label">Balance</span>
                            <span className="ledger-card__balance-value">
                              {formatCurrency(Math.abs(ledger.balance), activeCurrencyCode)}
                              <span className="ledger-card__balance-side">
                                {balanceSide(ledger.balance) === 'debit' ? 'Dr' : 'Cr'}
                              </span>
                            </span>
                          </div>
                        ) : null}
                        <div className="table-row__actions ledger-card__actions">
                          <button
                            type="button"
                            className="button button--ghost button--icon"
                            onClick={() => navigate(`/ledgers/${ledger.id}`)}
                            title={`View ledger ${ledger.name}`}
                            aria-label={`View ledger ${ledger.name}`}
                          >
                            <Eye size={16} />
                          </button>
                          <button
                            type="button"
                            className="button button--ghost button--icon"
                            onClick={() => navigate(`/ledgers/${ledger.id}/edit`)}
                            title={`Edit ledger ${ledger.name}`}
                            aria-label={`Edit ledger ${ledger.name}`}
                          >
                            <Pencil size={16} />
                          </button>
                          <button
                            type="button"
                            className="button button--danger button--icon"
                            onClick={() => void handleDeleteLedger(ledger)}
                            disabled={deletingLedgerId === ledger.id}
                            title={`Delete ledger ${ledger.name}`}
                            aria-label={`Delete ledger ${ledger.name}`}
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })
              : null}
          </div>

          {!failed && total > 0 ? (
            <div className="ledger-pagination">
              <button
                type="button"
                className="button button--ghost button--small"
                disabled={page <= 1}
                onClick={() => updateLedgerFilters({ page: page - 1 })}
                title="Previous page"
                aria-label="Previous page"
              >
                <ChevronLeft size={15} />
                Previous
              </button>
              <span className="ledger-pagination__status">
                Page <strong>{page}</strong> of {totalPages}
              </span>
              <button
                type="button"
                className="button button--ghost button--small"
                disabled={page >= totalPages}
                onClick={() => updateLedgerFilters({ page: page + 1 })}
                title="Next page"
                aria-label="Next page"
              >
                Next
                <ChevronRight size={15} />
              </button>
              <PageSizeSelect id="ledgers-page-size" value={pageSize} onChange={handlePageSizeChange} />
            </div>
          ) : null}
        </article>
      </section>

      {deleteTarget && !deleteTarget.preview.has_entries ? (
        <ConfirmDialog
          message={`Delete ledger ${deleteTarget.ledger.name}? You can't undo this.`}
          title="Delete ledger"
          confirmText="Delete"
          cancelText="Keep ledger"
          danger={true}
          confirmDisabled={deletingLedgerId !== null}
          onConfirm={() => void confirmDeleteLedger()}
          onCancel={cancelDeleteLedger}
        />
      ) : null}
      {deleteTarget && deleteTarget.preview.has_entries ? (
        <LedgerDeleteDialog
          ledgerName={deleteTarget.ledger.name}
          preview={deleteTarget.preview}
          canDelete={isAdmin}
          busy={deletingLedgerId !== null}
          error={deleteError}
          onConfirm={() => void confirmDeleteLedger()}
          onCancel={cancelDeleteLedger}
        />
      ) : null}
    </div>
  );
}
