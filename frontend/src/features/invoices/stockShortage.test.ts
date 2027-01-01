import { AxiosError, type AxiosResponse } from 'axios';
import { describe, expect, test } from 'vitest';
import { missingQuantity, readStockShortage, readStockShortages, shortageListSentence } from './stockShortage';

function failure(status: number, data: unknown) {
  return new AxiosError('failed', 'ERR_BAD_REQUEST', undefined, undefined, { status, data } as AxiosResponse);
}

describe('readStockShortage', () => {
  test('reads the product and the numbers from an insufficient-stock response', () => {
    const shortage = readStockShortage(
      failure(400, {
        detail: 'Insufficient inventory for Cordless Drill 500W',
        code: 'insufficient_stock',
        product_id: 7,
        product_name: 'Cordless Drill 500W',
        available: '0',
        required: '3',
      }),
    );
    expect(shortage).toEqual({ productId: 7, productName: 'Cordless Drill 500W', available: 0, required: 3 });
    expect(missingQuantity(shortage!)).toBe(3);
  });

  test('ignores every other failure, including a plain 400', () => {
    expect(readStockShortage(failure(400, { detail: 'Invoice date is outside the financial year' }))).toBeNull();
    expect(readStockShortage(failure(500, { code: 'insufficient_stock' }))).toBeNull();
    expect(readStockShortage(new Error('network'))).toBeNull();
  });

  test('asks for only what is missing when some stock is on hand', () => {
    expect(missingQuantity({ productId: 1, productName: 'x', available: 2, required: 5 })).toBe(3);
  });
});

describe('readStockShortages', () => {
  const single = {
    detail: 'Insufficient inventory for Toor Dal 1kg',
    code: 'insufficient_stock',
    product_id: 11,
    product_name: 'Toor Dal 1kg',
    available: '0',
    required: '5',
  };

  test('reads every short item from the shortages list', () => {
    const error = failure(400, {
      ...single,
      shortages: [
        { product_id: 11, product_name: 'Toor Dal 1kg', available: '0', required: '5' },
        { product_id: 12, product_name: 'Basmati Rice 5kg', available: '1', required: '3' },
        { product_id: 13, product_name: 'Sugar 1kg', available: '0', required: '10' },
      ],
    });
    expect(readStockShortages(error)).toEqual([
      { productId: 11, productName: 'Toor Dal 1kg', available: 0, required: 5 },
      { productId: 12, productName: 'Basmati Rice 5kg', available: 1, required: 3 },
      { productId: 13, productName: 'Sugar 1kg', available: 0, required: 10 },
    ]);
    expect(readStockShortage(error)).toEqual({ productId: 11, productName: 'Toor Dal 1kg', available: 0, required: 5 });
  });

  test('falls back to the single top-level fields as a list of one when there is no shortages list', () => {
    expect(readStockShortages(failure(400, single))).toEqual([
      { productId: 11, productName: 'Toor Dal 1kg', available: 0, required: 5 },
    ]);
  });

  test('falls back to the single fields when the shortages list is empty or unreadable', () => {
    expect(readStockShortages(failure(400, { ...single, shortages: [] }))).toHaveLength(1);
    expect(readStockShortages(failure(400, { ...single, shortages: [{ product_name: 'x' }] }))).toEqual([
      { productId: 11, productName: 'Toor Dal 1kg', available: 0, required: 5 },
    ]);
  });

  test('returns an empty list for every other failure', () => {
    expect(readStockShortages(failure(400, { detail: 'Invoice date is outside the financial year' }))).toEqual([]);
    expect(readStockShortages(failure(500, { ...single }))).toEqual([]);
    expect(readStockShortages(new Error('network'))).toEqual([]);
  });
});

describe('shortageListSentence', () => {
  test('names every short item with its stock and need in one sentence', () => {
    expect(shortageListSentence([
      { productId: 11, productName: 'Toor Dal 1kg', available: 0, required: 5 },
      { productId: 12, productName: 'Basmati Rice 5kg', available: 0, required: 2 },
      { productId: 13, productName: 'Sugar 1kg', available: 0, required: 10 },
    ])).toBe('Not enough stock for 3 items: Toor Dal 1kg (0 in stock, needs 5), Basmati Rice 5kg (0 in stock, needs 2), Sugar 1kg (0 in stock, needs 10).');
  });
});
