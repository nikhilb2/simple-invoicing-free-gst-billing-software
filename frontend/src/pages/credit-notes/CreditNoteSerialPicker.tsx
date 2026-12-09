import { useEffect, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { fetchAllProductSerials } from '../../features/serials/api';
import { serialQueryKeys } from '../../features/serials/queryKeys';
import {
  SERIALS_ALL_RETURNED,
  SERIALS_HEADING,
  SERIALS_HINT_EMPTY,
  SERIALS_HINT_TICKED,
  SERIALS_LOAD_FAILED,
  creditSerialRows,
  keepTickable,
  tickedCounter,
  type CreditSerialRow,
} from '../../utils/creditNoteSerials';

type SerialListProps = {
  /** Unique per line, for the list and error ids. */
  idPrefix: string;
  state: 'loading' | 'error' | 'ready';
  rows: CreditSerialRow[];
  picked: string[];
  /** The server's refusal of one of this line's serials, shown under the list. */
  error: string | null;
  onToggle: (serialNumber: string) => void;
  onRetry: () => void;
};

/**
 * The serials a bill line sold, as checkboxes (#1603). The units of one bill,
 * inside the line, so not the in-stock SerialPickerModal; it reuses its row
 * classes. A unit that can't come back is listed, disabled, with the reason.
 */
export function CreditNoteSerialList({ idPrefix, state, rows, picked, error, onToggle, onRetry }: SerialListProps) {
  const listId = `${idPrefix}-list`;
  const errorId = `${idPrefix}-error`;
  const tickable = rows.filter((row) => row.tickable).length;
  // The create-note blocker focuses this one, or the list when nothing can be
  // ticked yet (#1649).
  const firstTickable = rows.find((row) => row.tickable)?.serialNumber ?? null;

  let hint: React.ReactNode = null;
  // A refusal takes the hint's place under the list, as in the mock-ups.
  if (state === 'ready' && !error) {
    if (tickable === 0) {
      hint = <p className="credit-serials__hint">{SERIALS_ALL_RETURNED}</p>;
    } else if (picked.length === 0) {
      hint = <p className="serial-line__message">{SERIALS_HINT_EMPTY}</p>;
    } else {
      hint = <p className="credit-serials__hint">{SERIALS_HINT_TICKED}</p>;
    }
  }

  return (
    <fieldset className="credit-serials">
      <legend className="credit-serials__legend">{SERIALS_HEADING}</legend>
      {state === 'ready' ? <span className="credit-serials__count">{tickedCounter(picked, rows)}</span> : null}

      {state === 'loading' ? <p className="credit-serials__hint credit-serials__status">Loading serials…</p> : null}
      {state === 'error' ? (
        <p className="serial-line__message credit-serials__status">
          {SERIALS_LOAD_FAILED}{' '}
          <button type="button" className="link-button" onClick={onRetry}>Try again</button>
        </p>
      ) : null}

      {state !== 'error' ? (
        <ul
          id={listId}
          className="serial-picker__list credit-serials__list"
          // Focusable so the create-note blocker has somewhere to land while the
          // units load, or when none of them can be ticked (#1649).
          tabIndex={-1}
          aria-describedby={error ? errorId : undefined}
        >
          {rows.map((row) => {
            const isPicked = picked.includes(row.serialNumber);
            return (
              <li key={row.serialNumber}>
                <label
                  className={`serial-picker__row${isPicked ? ' is-picked' : ''}${row.tickable ? '' : ' is-disabled'}`}
                >
                  <input
                    type="checkbox"
                    id={row.serialNumber === firstTickable ? `${idPrefix}-first` : undefined}
                    checked={isPicked}
                    disabled={!row.tickable}
                    onChange={() => onToggle(row.serialNumber)}
                  />
                  <span className="serial-picker__number">{row.serialNumber}</span>
                  {row.detail ? <span className="serial-picker__meta">{row.detail}</span> : null}
                </label>
              </li>
            );
          })}
        </ul>
      ) : null}

      {hint}
      {error ? <p className="field-error credit-serials__error" id={errorId} role="alert">{error}</p> : null}
    </fieldset>
  );
}

type PickerProps = {
  idPrefix: string;
  productId: number;
  invoiceId: number;
  /** The line's `serial_numbers`: every unit that went out on it, oldest first. */
  billSerials: string[];
  picked: string[];
  error: string | null;
  /**
   * The new ticks. `refreshed` is true when they changed because the list was
   * read again (a unit no longer tickable was unticked), not because the user
   * ticked something: the refusal that caused the refresh must stay on screen.
   */
  onChange: (picked: string[], refreshed?: boolean) => void;
};

/** Loads the product's units and keeps the ticks to the ones that can still come back. */
export default function CreditNoteSerialPicker({ idPrefix, productId, invoiceId, billSerials, picked, error, onChange }: PickerProps) {
  const unitsQuery = useQuery({
    queryKey: serialQueryKeys.allUnits(productId),
    queryFn: () => fetchAllProductSerials(productId),
    // A unit returned a minute ago on another screen must show as returned.
    staleTime: 0,
    refetchOnMount: 'always',
  });

  const rows = useMemo(
    () => (unitsQuery.data ? creditSerialRows(billSerials, unitsQuery.data, invoiceId) : []),
    [billSerials, invoiceId, unitsQuery.data],
  );

  // After a refresh (a refusal, or a return made elsewhere), untick what is now disabled.
  useEffect(() => {
    if (!unitsQuery.data) return;
    const kept = keepTickable(picked, rows);
    if (kept.length !== picked.length) onChange(kept, true);
  }, [onChange, picked, rows, unitsQuery.data]);

  const state = unitsQuery.data ? 'ready' : unitsQuery.isError ? 'error' : 'loading';

  return (
    <CreditNoteSerialList
      idPrefix={idPrefix}
      state={state}
      rows={rows}
      picked={picked}
      error={error}
      onToggle={(serialNumber) => {
        const next = picked.includes(serialNumber)
          ? picked.filter((entry) => entry !== serialNumber)
          : [...picked, serialNumber];
        // Sent in the bill's order, whatever order they were ticked in.
        onChange(billSerials.filter((entry) => next.includes(entry)));
      }}
      onRetry={() => { void unitsQuery.refetch(); }}
    />
  );
}
