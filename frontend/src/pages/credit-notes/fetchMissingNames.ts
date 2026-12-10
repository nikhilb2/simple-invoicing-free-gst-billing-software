import { lineProductsToFetch } from '../invoices/lineProducts';
import { withLedger } from '../../utils/typedLedgerMatch';

/* #1635. The credit notes page loads one page of 500 products and 500 ledgers, and reads
   each bill item's name and each note's customer from those lists. Past the first 500 the
   name fell back to "Product #<id>" / "Customer #<id>". These work out what to fetch by id,
   the same way the invoice composer does (#1585, #1486), so the real name takes its place.
   Until the answer arrives, and if it fails, the number keeps showing as before. */

type WithId = { id: number };

/**
 * The product ids the shown bills use that the loaded page does not hold, each once.
 * Empty until the page has loaded, so nothing is fetched for a product still arriving,
 * and a shop inside the first 500 sends no extra request.
 */
export function billProductsToFetch(
  loaded: boolean,
  known: readonly WithId[],
  invoices: readonly { items: readonly { product_id: number }[] }[],
): number[] {
  const lines = invoices.flatMap((invoice) => invoice.items.map((item) => ({ productId: String(item.product_id) })));
  return lineProductsToFetch(loaded, known, lines);
}

/**
 * The ledger ids the shown notes (and the picked customer) use that the loaded page does
 * not hold, each once however many notes name the same customer. Empty until the page
 * has loaded, so a shop inside the first 500 sends no extra request.
 */
export function ledgersToFetch(
  loaded: boolean,
  known: readonly WithId[],
  ledgerIds: readonly number[],
): number[] {
  if (!loaded) return [];
  const knownIds = new Set(known.map((ledger) => ledger.id));
  const ids: number[] = [];
  for (const id of ledgerIds) {
    if (Number.isInteger(id) && id > 0 && !knownIds.has(id) && !ids.includes(id)) ids.push(id);
  }
  return ids;
}

/** The product list with the fetched products in it, no duplicates, one update. */
export function withProducts<P extends WithId>(list: readonly P[], fetched: readonly P[]): P[] {
  const added = fetched.filter(
    (product, at) => !list.some((entry) => entry.id === product.id)
      && fetched.findIndex((other) => other.id === product.id) === at,
  );
  return added.length > 0 ? [...list, ...added] : [...list];
}

/** The ledger list with the fetched ledgers in it, no duplicates, one update. */
export function withLedgers<L extends WithId>(list: readonly L[], fetched: readonly L[]): L[] {
  return fetched.reduce<L[]>((current, ledger) => withLedger(current, ledger), [...list]);
}

/**
 * The list after the page reloads its first 500 (the direction tab reloads them): the
 * loaded page, then each fetched or search-found entry the page does not hold, so a name
 * already found is not lost and asked for again. For an entry in both, the page's copy
 * is kept, since it is the newer one.
 */
export function keepFetched<T extends WithId>(loaded: readonly T[], current: readonly T[]): T[] {
  const loadedIds = new Set(loaded.map((entry) => entry.id));
  const kept = current.filter((entry) => !loadedIds.has(entry.id));
  return kept.length > 0 ? [...loaded, ...kept] : [...loaded];
}
