import { useCallback, useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import api from '../api/client';
import type { Ledger } from '../types/api';
import { focusLeftCombobox } from './comboboxFocus';
import { createOption, enterAction, reachableRows } from './productComboboxCreate';

type LedgerComboboxProps = {
  id: string;
  ledgers: Ledger[];
  value: string; // ledger id as string
  onChange: (ledgerId: string) => void;
  /**
   * Opt-in clear button, shown only once a ledger is selected. Omit it where
   * the selection is required (invoice forms) — there, having no ledger is not
   * a valid state, so there is nothing to clear back to.
   */
  onClear?: () => void;
  required?: boolean;
  disabled?: boolean;
  /** Message for the field when nothing is chosen. Default suits a generic ledger picker. */
  requiredMessage?: string;
  /** Placeholder while there are no ledgers at all. */
  emptyPlaceholder?: string;
  /**
   * Keep the box enabled with no ledgers, so a required check can still fail
   * on it. A disabled control is skipped by form validation, and the form
   * would be sent with no ledger. Focus then lands on it with nothing to pick.
   */
  keepEnabledWhenEmpty?: boolean;
  /**
   * Opt-in: when nothing matches the typed text, offer `Create <noun> "<text>"`
   * and call this with the text. Mirrors ProductCombobox. Without it the box
   * keeps the generic "No ledgers matching" line (Ledgers pages).
   */
  onCreateNew?: (name: string) => void;
  /** What the new record is called in the create option ("customer", "supplier"). */
  noun?: string;
  /** Shown as one muted line in the focused, empty dropdown while there are no ledgers at all. */
  emptyHint?: string;
  /**
   * Set true once to focus the box without opening its list (the composer's
   * desktop autofocus). The caller decides when; this only moves focus.
   */
  focusOnce?: boolean;
  /** Told whenever the list opens or closes, so the page can hide a hint the list would cover. */
  onOpenChange?: (open: boolean) => void;
};

export default function LedgerCombobox({ id, ledgers, value, onChange, onClear, required, disabled, requiredMessage = 'Pick a ledger from the list.', emptyPlaceholder = 'No ledgers available', keepEnabledWhenEmpty, onCreateNew, noun = 'ledger', emptyHint, focusOnce, onOpenChange }: LedgerComboboxProps) {
  const formatLedgerLabel = (ledger: Ledger) => ledger.gst ? `${ledger.name} (${ledger.gst})` : ledger.name;
  const formatSearchText = (ledger: Ledger) => `${ledger.name} ${ledger.gst || ''}`.toLowerCase();
  const selectedLedger = ledgers.find((l) => String(l.id) === value);
  const [query, setQuery] = useState(selectedLedger ? formatLedgerLabel(selectedLedger) : '');
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [searching, setSearching] = useState(false);
  const [serverResults, setServerResults] = useState<Ledger[] | null>(null);
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestRequest = useRef(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const skipOpenOnFocus = useRef(false);

  useEffect(() => { onOpenChange?.(open); }, [open, onOpenChange]);

  useEffect(() => {
    if (!focusOnce) return;
    skipOpenOnFocus.current = true;
    inputRef.current?.focus();
    skipOpenOnFocus.current = false;
  }, [focusOnce]);

  const clearServerSearch = useCallback(() => {
    latestRequest.current += 1;
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    searchTimerRef.current = null;
    setServerResults(null);
  }, []);

  useEffect(() => () => {
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    latestRequest.current += 1;
  }, []);

  // Sync label when external value changes (e.g. default ledger on load)
  useEffect(() => {
    const l = ledgers.find((ledger) => String(ledger.id) === value);
    if (l) setQuery(formatLedgerLabel(l));
  }, [value, ledgers]);

  // Typed text is not a selection, so `required` alone would pass with a
  // half-typed name and no ledger. Mirrors ProductCombobox.
  useEffect(() => {
    inputRef.current?.setCustomValidity(required && !value ? requiredMessage : '');
  }, [required, value, requiredMessage]);

  // Server results win when present. Callers hand us only the first page of
  // ledgers, so on a large book the one being searched for is very likely not
  // in that slice at all — filtering the prop alone would report "no match" for
  // a ledger that plainly exists. Mirrors ProductCombobox.
  const suggestions = open
    ? serverResults !== null
      ? serverResults
      : searching && query.trim() !== ''
        ? ledgers.filter((l) => formatSearchText(l).includes(query.toLowerCase()))
        : ledgers
    : [];

  const create = open
    ? createOption({ query, matchCount: suggestions.length, settled: serverResults !== null, canCreate: Boolean(onCreateNew), noun })
    : null;

  function handleCreate() {
    if (!create || !onCreateNew) return;
    clearServerSearch();
    setOpen(false);
    setActiveIndex(-1);
    setSearching(false);
    onCreateNew(create.name);
  }

  function handleInputChange(e: React.ChangeEvent<HTMLInputElement>) {
    const val = e.target.value;
    setQuery(val);
    setSearching(true);
    setOpen(true);
    setActiveIndex(-1);

    clearServerSearch();
    if (val.trim() === '') return;
    const requestId = latestRequest.current;
    searchTimerRef.current = setTimeout(() => {
      void (async () => {
        try {
          const res = await api.get<{ items: Ledger[] }>('/ledgers/', {
            params: { page: 1, page_size: 30, search: val.trim() },
          });
          if (latestRequest.current === requestId) setServerResults(res.data.items);
        } catch {
          // silently ignore search errors
        }
      })();
    }, 250);
  }

  function handleSelect(ledger: Ledger) {
    clearServerSearch();
    setQuery(formatLedgerLabel(ledger));
    setOpen(false);
    setActiveIndex(-1);
    setSearching(false);
    onChange(String(ledger.id));
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'Enter') {
        setOpen(true);
        setActiveIndex(0);
        e.preventDefault();
      }
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((i) => Math.min(i + 1, reachableRows(suggestions.length, Boolean(create)) - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const action = enterAction(activeIndex, suggestions.length, Boolean(create));
      if (action === 'select') handleSelect(suggestions[activeIndex]);
      else if (action === 'create') handleCreate();
    } else if (e.key === 'Escape') {
      clearServerSearch();
      setOpen(false);
      setActiveIndex(-1);
      setSearching(false);
      const l = ledgers.find((ledger) => String(ledger.id) === value);
      if (l) setQuery(formatLedgerLabel(l));
    }
  }

  // Scroll active item into view
  useEffect(() => {
    if (activeIndex >= 0 && listRef.current) {
      const item = listRef.current.children[activeIndex] as HTMLElement | undefined;
      item?.scrollIntoView({ block: 'nearest' });
    }
  }, [activeIndex]);

  // Close on outside click
  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        clearServerSearch();
        setOpen(false);
        setSearching(false);
        const l = ledgers.find((ledger) => String(ledger.id) === value);
        if (l) setQuery(formatLedgerLabel(l));
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [value, ledgers, clearServerSearch]);

  const listboxId = `${id}-listbox`;
  const showClear = Boolean(onClear && value);

  function handleClear() {
    clearServerSearch();
    setQuery('');
    setOpen(false);
    setSearching(false);
    setActiveIndex(-1);
    onClear?.();
    inputRef.current?.focus();
  }

  return (
    <div ref={containerRef} className="combobox" style={{ position: 'relative' }}
      onBlur={(e) => {
        // Tab or Shift+Tab into another box: close the list. A mouse pick keeps
        // focus in the input (options preventDefault on mousedown), so it is
        // not affected, and the typed text is left as it is.
        if (!focusLeftCombobox(containerRef.current, e.relatedTarget)) return;
        clearServerSearch();
        setOpen(false);
        setSearching(false);
        setActiveIndex(-1);
      }}
    >
      <input
        ref={inputRef}
        id={id}
        className={`input${showClear ? ' input--clearable' : ''}`}
        type="text"
        autoComplete="off"
        role="combobox"
        aria-expanded={open}
        aria-autocomplete="list"
        aria-controls={listboxId}
        aria-activedescendant={activeIndex >= 0 ? `${id}-option-${activeIndex}` : undefined}
        value={query}
        onChange={handleInputChange}
        onFocus={() => { if (!skipOpenOnFocus.current) setOpen(true); setSearching(false); inputRef.current?.select(); }}
        onKeyDown={handleKeyDown}
        placeholder={ledgers.length === 0 ? emptyPlaceholder : 'Search by name or GSTIN…'}
        required={required}
        disabled={disabled || (ledgers.length === 0 && !keepEnabledWhenEmpty)}
        data-focus-on-error={ledgers.length === 0 ? 'true' : undefined}
      />
      {showClear && (
        <button
          type="button"
          className="combobox__clear"
          aria-label="Clear selection"
          // mousedown would fire before the input's blur/outside-click handler
          // re-syncs the old label back in.
          onMouseDown={(e) => { e.preventDefault(); handleClear(); }}
        >
          <X size={14} aria-hidden="true" />
        </button>
      )}
      {open && suggestions.length > 0 && (
        <ul
          ref={listRef}
          id={listboxId}
          role="listbox"
          className="combobox__list"
          style={{
            position: 'absolute',
            top: '100%',
            left: 0,
            right: 0,
            zIndex: 50,
            maxHeight: '200px',
            overflowY: 'auto',
            margin: 0,
            padding: 0,
            listStyle: 'none',
            border: '1px solid var(--border)',
            borderRadius: '6px',
            background: 'var(--surface)',
            boxShadow: '0 4px 12px rgb(var(--rgb-shadow) / 0.12)',
          }}
        >
          {suggestions.map((l, i) => (
            <li
              key={l.id}
              id={`${id}-option-${i}`}
              role="option"
              aria-selected={String(l.id) === value}
              onMouseDown={(e) => { e.preventDefault(); handleSelect(l); }}
              style={{
                padding: '8px 12px',
                cursor: 'pointer',
                background: i === activeIndex ? 'var(--accent)' : String(l.id) === value ? 'var(--surface-subtle)' : 'transparent',
                color: i === activeIndex ? 'var(--on-accent)' : 'var(--text)',
              }}
            >
              {l.name}
              {l.gst ? (
                <span style={{ opacity: 0.75, fontSize: '0.85em', color: i === activeIndex ? 'var(--on-accent)' : 'var(--muted)' }}> ({l.gst})</span>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {open && suggestions.length === 0 && query.trim() === '' && ledgers.length === 0 && emptyHint && (
        <div
          style={{
            position: 'absolute',
            top: '100%',
            left: 0,
            right: 0,
            zIndex: 50,
            padding: '8px 12px',
            border: '1px solid var(--border)',
            borderRadius: '6px',
            background: 'var(--surface)',
            color: 'var(--text-muted)',
            fontSize: '0.9em',
          }}
        >
          {emptyHint}
        </div>
      )}
      {open && suggestions.length === 0 && (create || (searching && query.trim() !== '')) && (
        <div
          style={{
            position: 'absolute',
            top: '100%',
            left: 0,
            right: 0,
            zIndex: 50,
            border: '1px solid var(--border)',
            borderRadius: '6px',
            background: 'var(--surface)',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              padding: '8px 12px',
              color: 'var(--text-muted)',
              fontSize: '0.9em',
              borderBottom: create ? '1px solid var(--border)' : undefined,
            }}
          >
            No {onCreateNew ? `${noun}s` : 'ledgers'} matching "{query}"
          </div>
          {create && (
            <ul ref={listRef} id={listboxId} role="listbox" style={{ margin: 0, padding: 0, listStyle: 'none' }}>
              <li
                id={`${id}-option-0`}
                role="option"
                aria-selected={activeIndex === 0}
                onMouseDown={(e) => { e.preventDefault(); handleCreate(); }}
                style={{
                  padding: '8px 12px',
                  minHeight: 44,
                  boxSizing: 'border-box',
                  display: 'flex',
                  alignItems: 'center',
                  cursor: 'pointer',
                  fontWeight: 600,
                  background: activeIndex === 0 ? 'var(--accent)' : 'transparent',
                  color: activeIndex === 0 ? 'var(--on-accent)' : 'var(--accent)',
                }}
              >
                + {create.label}
              </li>
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
