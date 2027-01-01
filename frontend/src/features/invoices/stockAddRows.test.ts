import { describe, expect, test, vi } from 'vitest';
import {
  NEGATIVE_ROW_ERROR,
  NOTHING_TO_ADD_ERROR,
  initialRowValues,
  planStockAdd,
  saveStockRows,
  stockAddedMessage,
} from './stockAddRows';

const rows = [
  { productId: 11, productName: 'Toor Dal 1kg', available: 0, required: 5 },
  { productId: 12, productName: 'Basmati Rice 5kg', available: 1, required: 3 },
  { productId: 13, productName: 'Sugar 1kg', available: 0, required: 10 },
];
const none = new Set<number>();

describe('Add stock rows', () => {
  test('pre-fill each row with what the bill is missing', () => {
    expect(initialRowValues(rows)).toEqual({ 11: '5', 12: '2', 13: '10' });
  });

  test('save every row above 0, in order', () => {
    expect(planStockAdd(rows, initialRowValues(rows), none)).toEqual({
      toSave: [
        { productId: 11, quantity: 5 },
        { productId: 12, quantity: 2 },
        { productId: 13, quantity: 10 },
      ],
      rowErrors: {},
      formError: '',
    });
  });

  test('skip a row set to 0 or left empty', () => {
    const plan = planStockAdd(rows, { 11: '0', 12: '', 13: '4' }, none);
    expect(plan.toSave).toEqual([{ productId: 13, quantity: 4 }]);
    expect(plan.formError).toBe('');
  });

  test('a negative number shows the row message and saves nothing', () => {
    const plan = planStockAdd(rows, { 11: '5', 12: '-2', 13: '10' }, none);
    expect(plan.toSave).toEqual([]);
    expect(plan.rowErrors).toEqual({ 12: NEGATIVE_ROW_ERROR });
    expect(NEGATIVE_ROW_ERROR).toBe('Enter 0 or more. To remove stock, use Update stock in Products & Stock.');
  });

  test('every row at 0 asks for at least one item', () => {
    const plan = planStockAdd(rows, { 11: '0', 12: '0', 13: '' }, none);
    expect(plan.toSave).toEqual([]);
    expect(plan.formError).toBe(NOTHING_TO_ADD_ERROR);
    expect(NOTHING_TO_ADD_ERROR).toBe('Enter how many to add for at least one item.');
  });

  test('after a failed add, a retry saves only the rows not added yet', async () => {
    const values = initialRowValues(rows);
    const post = vi.fn()
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce(new Error('Product not found'))
      .mockResolvedValue({});

    const first = await saveStockRows(planStockAdd(rows, values, none).toSave, post);
    expect(first.saved).toEqual([11]);
    expect(first.failed).toBe(true);
    expect((first.error as Error).message).toBe('Product not found');
    expect(post).toHaveBeenCalledTimes(2);

    const added = new Set(first.saved);
    const retry = planStockAdd(rows, values, added);
    expect(retry.toSave).toEqual([
      { productId: 12, quantity: 2 },
      { productId: 13, quantity: 10 },
    ]);
    const second = await saveStockRows(retry.toSave, post);
    expect(second).toEqual({ saved: [12, 13], failed: false });
    expect(post.mock.calls.map(([payload]) => payload)).toEqual([
      { product_id: 11, quantity: 5 },
      { product_id: 12, quantity: 2 },
      { product_id: 12, quantity: 2 },
      { product_id: 13, quantity: 10 },
    ]);
  });

  test('after a partial save, zeros on the rest finish without a complaint', () => {
    const plan = planStockAdd(rows, { 11: '5', 12: '0', 13: '0' }, new Set([11]));
    expect(plan).toEqual({ toSave: [], rowErrors: {}, formError: '' });
  });

  test('the success message counts the rows saved', () => {
    expect(stockAddedMessage(3)).toBe('Stock added for 3 items. Your bill is still filled in, so you can create it now.');
    expect(stockAddedMessage(1)).toBe('Stock added for 1 item. Your bill is still filled in, so you can create it now.');
  });
});
