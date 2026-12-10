import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { startLineProductFetch } from '../invoices/lineProducts';
import { billProductsToFetch, keepFetched, ledgersToFetch, withLedgers, withProducts } from './fetchMissingNames';

/* #1635: past the first 500 products or customers, credit notes showed
   "Product #<id>" and "Customer #<id>" instead of the real names. */

type P = { id: number; name: string; allow_decimal: boolean; track_serials: boolean };
type L = { id: number; name: string; phone_number: string };

const productPage: P[] = Array.from({ length: 500 }, (_, i) => ({
  id: i + 1, name: `Filler item ${i + 1}`, allow_decimal: true, track_serials: false,
}));
const lateProduct: P = { id: 521, name: 'Zzz Late item', allow_decimal: false, track_serials: true };
const ledgerPage: L[] = Array.from({ length: 500 }, (_, i) => ({
  id: i + 1, name: `Filler customer ${i + 1}`, phone_number: '9000000000',
}));
const lateLedger: L = { id: 8155, name: 'Zzz Late customer', phone_number: '9812345678' };

const productName = (products: readonly P[], id: number) =>
  products.find((entry) => entry.id === id)?.name || `Product #${id}`;
const customerName = (ledgers: readonly L[], id: number) =>
  ledgers.find((entry) => entry.id === id)?.name || `Customer #${id}`;

describe('billProductsToFetch: a bill item past the first 500 products', () => {
  const bills = [
    { items: [{ product_id: 3 }, { product_id: 521 }] },
    { items: [{ product_id: 521 }] },
  ];

  it('asks for nothing until the page has loaded', () => {
    expect(billProductsToFetch(false, [], bills)).toEqual([]);
  });

  it('asks once for the item the page lacks, and not at all inside the first 500', () => {
    expect(billProductsToFetch(true, productPage, bills)).toEqual([521]);
    expect(billProductsToFetch(true, productPage, [{ items: [{ product_id: 3 }] }])).toEqual([]);
    expect(billProductsToFetch(true, [...productPage, lateProduct], bills)).toEqual([]);
  });

  it('the fetched item replaces the number and brings its quantity rules', async () => {
    let products: P[] = [...productPage];
    expect(productName(products, 521)).toBe('Product #521');
    const fetchById = vi.fn(async (id: number) => ({ ...lateProduct, id }));
    startLineProductFetch(billProductsToFetch(true, products, bills), fetchById, (fetched) => {
      products = withProducts(products, fetched);
    });
    await vi.waitFor(() => expect(products).toHaveLength(501));
    expect(fetchById).toHaveBeenCalledTimes(1);
    expect(fetchById).toHaveBeenCalledWith(521);
    expect(productName(products, 521)).toBe('Zzz Late item');
    const matched = products.find((entry) => entry.id === 521);
    expect(matched?.allow_decimal).toBe(false);
    expect(matched?.track_serials).toBe(true);
  });

  it('a deleted item keeps its number, with no error and no duplicate on a repeat answer', async () => {
    let products: P[] = [...productPage];
    const onLoaded = vi.fn((fetched: P[]) => { products = withProducts(products, fetched); });
    startLineProductFetch([521], async () => { throw new Error('404'); }, onLoaded);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(onLoaded).not.toHaveBeenCalled();
    expect(productName(products, 521)).toBe('Product #521');
    expect(withProducts([...productPage, lateProduct], [lateProduct, lateProduct])).toHaveLength(501);
  });
});

describe('ledgersToFetch: a note customer past the first 500 ledgers', () => {
  const noteLedgerIds = [1, 8155, 8155, 8155];

  it('asks for nothing until the page has loaded', () => {
    expect(ledgersToFetch(false, [], noteLedgerIds)).toEqual([]);
  });

  it('asks once per distinct customer the page lacks, and not at all inside the first 500', () => {
    expect(ledgersToFetch(true, ledgerPage, noteLedgerIds)).toEqual([8155]);
    expect(ledgersToFetch(true, ledgerPage, [1, 2])).toEqual([]);
    expect(ledgersToFetch(true, [...ledgerPage, lateLedger], noteLedgerIds)).toEqual([]);
    expect(ledgersToFetch(true, ledgerPage, [0, -1])).toEqual([]);
  });

  it('the fetched customer replaces the number and brings the preview phone number', async () => {
    let ledgers: L[] = [...ledgerPage];
    expect(customerName(ledgers, 8155)).toBe('Customer #8155');
    const fetchById = vi.fn(async (id: number) => ({ ...lateLedger, id }));
    startLineProductFetch(ledgersToFetch(true, ledgers, noteLedgerIds), fetchById, (fetched) => {
      ledgers = withLedgers(ledgers, fetched);
    });
    await vi.waitFor(() => expect(ledgers).toHaveLength(501));
    expect(fetchById).toHaveBeenCalledTimes(1);
    expect(customerName(ledgers, 8155)).toBe('Zzz Late customer');
    expect(ledgers.find((entry) => entry.id === 8155)?.phone_number).toBe('9812345678');
    expect(withLedgers(ledgers, [lateLedger])).toHaveLength(501);
  });

  it('a deleted customer keeps its number, with no error', async () => {
    const onLoaded = vi.fn();
    startLineProductFetch([8155], async () => { throw new Error('404'); }, onLoaded);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(onLoaded).not.toHaveBeenCalled();
    expect(customerName(ledgerPage, 8155)).toBe('Customer #8155');
  });
});

describe('keepFetched: a reload of the first 500 keeps names already found', () => {
  it('keeps a fetched entry the page lacks and takes the page copy for one in both', () => {
    const fresh = { ...ledgerPage[0], name: 'Renamed customer' };
    const reloaded = keepFetched([fresh, ...ledgerPage.slice(1)], [...ledgerPage, lateLedger]);
    expect(reloaded).toHaveLength(501);
    expect(customerName(reloaded, 1)).toBe('Renamed customer');
    expect(customerName(reloaded, 8155)).toBe('Zzz Late customer');
  });
});

/* The tests run without a DOM, so the page's wiring is read from the source. */
describe('the credit notes page fetches what its first 500 lack', () => {
  const pageSource = readFileSync(fileURLToPath(new URL('../CreditNotesPage.tsx', import.meta.url)), 'utf8');

  it('fetches bill items and note customers by id, each once, into the same lists', () => {
    expect(pageSource).toContain('billProductsToFetch(!loadingBootstrap, products, filteredInvoices)');
    expect(pageSource).toContain('useLineProductFetch(missingBillProductIds, fetchProductById, (fetched) =>');
    expect(pageSource).toContain('ledgersToFetch(!loadingBootstrap, ledgers, [');
    expect(pageSource).toContain('useLineProductFetch(missingLedgerIds, fetchLedgerById, (fetched) =>');
    expect(pageSource).toContain('setProducts((current) => withProducts(current, fetched));');
    expect(pageSource).toContain('setLedgers((current) => withLedgers(current, fetched));');
  });

  it('keeps what the customer search found, and keeps fetched names across a reload', () => {
    expect(pageSource).toContain('function handleLedgerChange(nextLedgerId: string, ledger?: Ledger)');
    expect(pageSource).toContain('setLedgers((current) => withLedger(current, ledger));');
    expect(pageSource).toContain('setLedgers((current) => keepFetched(ledgersRes.data.items, current));');
    expect(pageSource).toContain('setProducts((current) => keepFetched(productsRes.data.items, current));');
  });

  it('does not raise the 500 limit', () => {
    expect(pageSource).not.toMatch(/page_size: (?!500\b|1\b)\d+/);
    expect(pageSource).toContain("api.get<PaginatedLedgers>('/ledgers/', { params: { page_size: 500 } })");
    expect(pageSource).toContain("api.get<PaginatedProducts>('/products/', { params: { page_size: 500 } })");
  });
});
