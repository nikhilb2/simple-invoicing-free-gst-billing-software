import { missingQuantity, type StockShortage } from './stockShortage';
import type { StockUpdateStart } from '../../store/useInvoiceComposerStore';

/* The Add stock sheet opened from the "not enough stock" notice: one row per
   short item, each pre-filled with what the bill is missing. */

export const NEGATIVE_ROW_ERROR = 'Enter 0 or more. To remove stock, use Update stock in Products & Stock.';
export const NOTHING_TO_ADD_ERROR = 'Enter how many to add for at least one item.';

/** What each row's box starts with: the units this bill is missing. */
export function initialRowValues(shortages: StockShortage[]): Record<number, string> {
  return Object.fromEntries(shortages.map((shortage) => [shortage.productId, String(missingQuantity(shortage))]));
}

export type StockAddPlan = {
  /** One adjustment per row with a number above 0, in the sheet's order. */
  toSave: { productId: number; quantity: number }[];
  /** A message under each row that stops the save. Nothing is saved while any is set. */
  rowErrors: Record<number, string>;
  /** A message for the sheet's error spot. */
  formError: string;
};

/**
 * What tapping Add stock should save. Rows already added are left out, so a
 * retry after a failed add saves only the rest. An empty box or 0 skips its row.
 */
export function planStockAdd(
  shortages: StockShortage[],
  values: Record<number, string>,
  added: ReadonlySet<number>,
): StockAddPlan {
  const toSave: StockAddPlan['toSave'] = [];
  const rowErrors: Record<number, string> = {};
  for (const shortage of shortages) {
    if (added.has(shortage.productId)) continue;
    const text = (values[shortage.productId] ?? '').trim();
    if (text === '') continue;
    const quantity = Number(text);
    if (!Number.isFinite(quantity) || quantity < 0) {
      rowErrors[shortage.productId] = NEGATIVE_ROW_ERROR;
      continue;
    }
    if (quantity > 0) toSave.push({ productId: shortage.productId, quantity });
  }
  if (Object.keys(rowErrors).length > 0) return { toSave: [], rowErrors, formError: '' };
  // After a partial save, zeros on the rest just mean "that's all": nothing to complain about.
  const formError = toSave.length === 0 && added.size === 0 ? NOTHING_TO_ADD_ERROR : '';
  return { toSave, rowErrors, formError };
}

/**
 * Saves the adjustments one after another and stops at the first failure.
 * Returns the products saved and, when one failed, the error that stopped it.
 */
export async function saveStockRows(
  toSave: StockAddPlan['toSave'],
  post: (payload: { product_id: number; quantity: number }) => Promise<unknown>,
): Promise<{ saved: number[]; failed: boolean; error?: unknown }> {
  const saved: number[] = [];
  for (const row of toSave) {
    try {
      await post({ product_id: row.productId, quantity: row.quantity });
    } catch (error) {
      return { saved, failed: true, error };
    }
    saved.push(row.productId);
  }
  return { saved, failed: false };
}

/** The success toast; the count is the rows saved. */
export function stockAddedMessage(count: number): string {
  return `Stock added for ${count} ${count === 1 ? 'item' : 'items'}. Your bill is still filled in, so you can create it now.`;
}

/** The hint under the quantity. Opened from the "not enough stock" notice for one
    item, it says the pre-filled number leaves that item at 0 after the bill. */
export function stockAdjustmentHint(start: StockUpdateStart | null): string[] {
  const shortage = start?.shortages?.length === 1 ? start.shortages[0] : null;
  if (!start || !shortage) {
    return ['Use positive numbers to increase stock, negative numbers (like -5) to decrease stock.'];
  }
  return [
    `${start.quantity} is just what this bill needs, so ${shortage.productName} will be at 0 after you create it. Add more if you have more on hand.`,
    'Use a negative number (like -5) to remove stock.',
  ];
}
