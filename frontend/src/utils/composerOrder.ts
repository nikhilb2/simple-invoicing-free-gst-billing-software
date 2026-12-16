import { useCallback, useState } from 'react';
import { isFirstRun } from './getStarted';

/**
 * Which order the invoice composer's fields are in on this visit (#1800).
 * 'first-bill': Customer, Items, then Bill type and Invoice date. 'today': Bill type first.
 */
export type ComposerOrder = 'first-bill' | 'today';

/**
 * The order for the next render, given the one on screen.
 *
 * - `plain`: a plain new bill (no URL that picks a document, not editing, not opened as a quotation).
 * - `hasInvoice`: `undefined` while loading or failed is NOT a first run, so a company with bills
 *   never sees the new order, not even for a moment.
 * - `touched`: the person has tapped or typed in the form on this visit.
 *
 * The form must not move under someone's finger, so the new order is only taken up before the form
 * is touched; once shown it stays, whatever the bill type (after "Change" too), until the company
 * has a bill (the first one was saved) or the page stops being a plain new bill.
 */
export function nextComposerOrder(
  current: ComposerOrder,
  { plain, hasInvoice, touched }: { plain: boolean; hasInvoice: boolean | null | undefined; touched: boolean },
): ComposerOrder {
  if (!plain || hasInvoice === true) return 'today';
  if (current === 'first-bill') return 'first-bill';
  return isFirstRun(hasInvoice) && !touched ? 'first-bill' : 'today';
}

/**
 * Holds the order for this visit. `markTouched` goes on the form's tap, key and input handlers (not
 * focus: Customer takes focus on its own). Use `onInput`, never `onInputCapture`: a state change in
 * the capture phase re-renders the form before the field's own onChange, which puts the old value
 * back and loses what autofill or dictation entered.
 */
export function useComposerOrder(input: { plain: boolean; hasInvoice: boolean | null | undefined }) {
  const [touched, setTouched] = useState(false);
  const [order, setOrder] = useState<ComposerOrder>('today');
  const next = nextComposerOrder(order, { ...input, touched });
  // Adjusted while rendering, so a company already known to have no bill never paints the old order first.
  if (next !== order) setOrder(next);
  const markTouched = useCallback(() => setTouched(true), []);
  return { order: next, markTouched };
}
