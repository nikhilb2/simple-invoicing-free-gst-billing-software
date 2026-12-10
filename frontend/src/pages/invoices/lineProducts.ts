import { useEffect, useRef } from 'react';

/* #1585. The composer loads one page of 500 products, and its totals, item box, unit and GST
   rate read each line's product from that list. A line whose product is not in it is left out
   of the total. These keep every product a line uses in the list. */

type WithId = { id: number };
type Line = { productId: string };

/** The product ids the lines use, each once, in line order. A line with no item adds none. */
export function lineProductIds(lines: readonly Line[]): number[] {
  const ids: number[] = [];
  for (const line of lines) {
    const id = Number(line.productId);
    if (line.productId && Number.isInteger(id) && id > 0 && !ids.includes(id)) ids.push(id);
  }
  return ids;
}

/**
 * The list after the composer reloads its data: the loaded page, then each product a line still
 * uses that the page does not hold (one picked from the server search, or fetched for a saved
 * bill). For a product in both, the page's copy is kept, since it is the newer one.
 */
export function keepProductsInUse<P extends WithId>(loaded: readonly P[], current: readonly P[], lines: readonly Line[]): P[] {
  const loadedIds = new Set(loaded.map((product) => product.id));
  const used = new Set(lineProductIds(lines));
  const kept = current.filter((product) => used.has(product.id) && !loadedIds.has(product.id));
  return kept.length > 0 ? [...loaded, ...kept] : [...loaded];
}

/**
 * The ids lines use that neither the loaded page nor the list in state holds: a saved bill,
 * quotation or challan opened past the first 500 products. Empty until the page has loaded, so
 * nothing is fetched for a product that is still arriving.
 */
export function lineProductsToFetch(loaded: boolean, known: readonly WithId[], lines: readonly Line[]): number[] {
  if (!loaded) return [];
  const knownIds = new Set(known.map((product) => product.id));
  return lineProductIds(lines).filter((id) => !knownIds.has(id));
}

/**
 * Fetches each missing product by id and hands over everything that arrived in one call, so the
 * list is updated once. A failed request (say the product was deleted) is left alone. Returns the
 * cleanup that stops late answers being used.
 */
export function startLineProductFetch<P>(
  ids: readonly number[],
  fetchById: (id: number) => Promise<P>,
  onLoaded: (products: P[]) => void,
): () => void {
  if (ids.length === 0) return () => {};
  let cancelled = false;
  void Promise.allSettled(ids.map((id) => fetchById(id))).then((results) => {
    if (cancelled) return;
    const loaded: P[] = [];
    for (const result of results) if (result.status === 'fulfilled') loaded.push(result.value);
    // The line's item box stays empty for a failed one, as before.
    if (loaded.length > 0) onLoaded(loaded);
  });
  return () => { cancelled = true; };
}

/**
 * Fetches the ids that were not asked for yet. An id is requested once: a product arriving
 * changes the set of missing ids, but that must not cancel or repeat the requests still on the
 * way, and an id that failed is not asked for again. Only unmounting cancels.
 */
export function useLineProductFetch<P>(
  ids: readonly number[],
  fetchById: (id: number) => Promise<P>,
  onLoaded: (products: P[]) => void,
): void {
  const requested = useRef(new Set<number>());
  const cancels = useRef(new Set<() => void>());
  const key = ids.join(',');
  // fetchById and onLoaded are stable callers; only a new set of missing ids should fetch.
  useEffect(() => {
    const fresh = ids.filter((id) => !requested.current.has(id));
    if (fresh.length === 0) return;
    fresh.forEach((id) => requested.current.add(id));
    cancels.current.add(startLineProductFetch(fresh, fetchById, onLoaded));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  useEffect(() => {
    const pending = cancels.current;
    const asked = requested.current;
    return () => {
      pending.forEach((cancel) => cancel());
      pending.clear();
      asked.clear();
    };
  }, []);
}
