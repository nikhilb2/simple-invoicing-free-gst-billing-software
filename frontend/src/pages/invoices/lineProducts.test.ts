import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { computeInvoiceTotals, type InvoiceTotalLine } from '../../utils/invoiceTotals';
import { keepProductsInUse, lineProductIds, lineProductsToFetch, startLineProductFetch } from './lineProducts';

/* #1585: a bill line whose item is past the composer's first 500 products dropped out of the total. */
type P = { id: number; name: string; price: number; gst_rate: number };
type Line = { productId: string; quantity: string; unit_price: string };

const page: P[] = Array.from({ length: 500 }, (_, i) => ({ id: i + 1, name: `Item ${String(i + 1).padStart(3, '0')}`, price: 10, gst_rate: 5 }));
const late: P = { id: 521, name: 'Zzz Late item', price: 1000, gst_rate: 18 };

/* The same steps as the composer's totalLines: a line whose product the list lacks is left out. */
function totalFor(products: readonly P[], lines: readonly Line[]) {
  const totalLines = lines.flatMap((line): InvoiceTotalLine[] => {
    const product = products.find((entry) => entry.id === Number(line.productId));
    if (!product) return [];
    return [{ quantity: Number(line.quantity), unitPrice: line.unit_price ? Number(line.unit_price) : product.price, gstRate: product.gst_rate }];
  });
  return computeInvoiceTotals(totalLines, { taxInclusive: false, interstateSupply: true }).total;
}

describe('lineProductIds', () => {
  it('lists each picked item once and skips lines with no item', () => {
    expect(lineProductIds([{ productId: '521' }, { productId: '' }, { productId: '3' }, { productId: '521' }])).toEqual([521, 3]);
  });
});

describe('keepProductsInUse: a reload keeps a product a line uses', () => {
  const lines: Line[] = [{ productId: '521', quantity: '2', unit_price: '1000' }];

  it('keeps an item picked from the server search when the list reloads', () => {
    const beforeReload = [...page, late];
    expect(totalFor(beforeReload, lines)).toBe(2360);
    // What main did: the reload replaced the list with the first 500, and the bill read ₹0.00.
    expect(totalFor(page, lines)).toBe(0);
    const afterReload = keepProductsInUse(page, beforeReload, lines);
    expect(afterReload).toEqual([...page, late]);
    expect(totalFor(afterReload, lines)).toBe(2360);
  });

  it('keeps the saved copy after "Allow decimals for this product"', () => {
    const saved = { ...late, allow_decimal: true };
    const afterReload = keepProductsInUse<P>(page, [...page, saved], lines);
    expect(afterReload[afterReload.length - 1]).toBe(saved);
  });

  it('takes the page\'s copy for a product in both, and adds no duplicate', () => {
    const fresh = { ...page[0], price: 99 };
    const loaded = [fresh, ...page.slice(1)];
    const afterReload = keepProductsInUse(loaded, [...page, late], [{ productId: '1' }, { productId: '521' }]);
    expect(afterReload.filter((product) => product.id === 1)).toEqual([fresh]);
    expect(afterReload).toHaveLength(501);
  });

  it('drops a product no line uses any more, as before', () => {
    expect(keepProductsInUse(page, [...page, late], [{ productId: '2' }])).toEqual(page);
  });
});

describe('lineProductsToFetch: a saved bill opened past the first 500', () => {
  const lines: Line[] = [{ productId: '3', quantity: '1', unit_price: '10' }, { productId: '521', quantity: '2', unit_price: '1000' }];

  it('asks for nothing until the page has loaded', () => {
    expect(lineProductsToFetch(false, [], lines)).toEqual([]);
  });

  it('asks only for the lines\' items the page and the list lack', () => {
    expect(lineProductsToFetch(true, page, lines)).toEqual([521]);
    expect(lineProductsToFetch(true, [...page, late], lines)).toEqual([]);
  });

  it('an edited bill adds up once its item is fetched', async () => {
    let products: P[] = [...page];
    // What main did: only the ₹10 line counted (₹10.50 with 5% GST), the ₹2,360.00 line was left out.
    expect(totalFor(products, lines)).toBe(10.5);
    const fetchById = vi.fn(async (id: number) => ({ ...late, id }));
    startLineProductFetch(lineProductsToFetch(true, products, lines), fetchById, (fetched) => {
      products = [...products, ...fetched.filter((product) => !products.some((entry) => entry.id === product.id))];
    });
    await vi.waitFor(() => expect(products).toHaveLength(501));
    expect(fetchById).toHaveBeenCalledTimes(1);
    expect(fetchById).toHaveBeenCalledWith(521);
    expect(totalFor(products, lines)).toBe(2370.5);
  });
});

describe('startLineProductFetch', () => {
  it('sends nothing for no ids, ignores late answers after cleanup and swallows failures', async () => {
    const onLoaded = vi.fn();
    const fetchById = vi.fn(async (id: number) => ({ id }));
    startLineProductFetch([], fetchById, onLoaded);
    expect(fetchById).not.toHaveBeenCalled();
    startLineProductFetch([600], fetchById, onLoaded)();
    startLineProductFetch([601], async () => { throw new Error('404'); }, onLoaded);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(onLoaded).not.toHaveBeenCalled();
  });

  it('two missing ids are each requested once and arrive in one update', async () => {
    const fetchById = vi.fn(async (id: number) => ({ id }));
    const onLoaded = vi.fn();
    startLineProductFetch([601, 602], fetchById, onLoaded);
    await vi.waitFor(() => expect(onLoaded).toHaveBeenCalledTimes(1));
    expect(fetchById.mock.calls.map(([id]) => id)).toEqual([601, 602]);
    expect(onLoaded).toHaveBeenCalledWith([{ id: 601 }, { id: 602 }]);
  });

  it('keeps the ones that arrived when another fails', async () => {
    const onLoaded = vi.fn();
    startLineProductFetch([601, 602], async (id) => { if (id === 601) throw new Error('404'); return { id }; }, onLoaded);
    await vi.waitFor(() => expect(onLoaded).toHaveBeenCalledWith([{ id: 602 }]));
  });
});

/* The tests run without a DOM, so the page's wiring is read from the source. */
describe('the composer keeps every line\'s product', () => {
  const pageSource = readFileSync(fileURLToPath(new URL('./InvoicesPageView.tsx', import.meta.url)), 'utf8');

  it('merges the reloaded products, never replaces them', () => {
    expect(pageSource).not.toContain('setProducts(composerQuery.data.products)');
    expect(pageSource).toContain('setProducts((current) => keepProductsInUse(loadedProducts, current, itemsRef.current));');
  });

  it('asks for each missing id once, and cancels only on unmount', () => {
    const hookSource = readFileSync(fileURLToPath(new URL('./lineProducts.ts', import.meta.url)), 'utf8');
    expect(hookSource).toContain('requested.current.has(id)');
    expect(hookSource).not.toMatch(/useEffect\(\(\) => startLineProductFetch/);
  });

  it('fetches the items of an opened bill, quotation or challan that the page lacks', () => {
    expect(pageSource).toContain('lineProductsToFetch(Boolean(composerQuery.data), [...(composerQuery.data?.products ?? []), ...products], items)');
    expect(pageSource).toContain('useLineProductFetch(missingLineProductIds, fetchProductById, (fetched) => adoptProducts(fetched));');
  });
});
