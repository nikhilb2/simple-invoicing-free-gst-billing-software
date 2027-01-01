import axios from 'axios';

/** What the API says when a sale needs more of a product than the shop holds. */
export type StockShortage = {
  productId: number;
  productName: string;
  available: number;
  required: number;
};

function toShortage(entry: Record<string, unknown> | undefined): StockShortage | null {
  if (!entry) return null;
  const productId = Number(entry.product_id);
  const available = Number(entry.available);
  const required = Number(entry.required);
  if (!Number.isFinite(productId) || !Number.isFinite(available) || !Number.isFinite(required)) return null;
  return {
    productId,
    productName: typeof entry.product_name === 'string' ? entry.product_name : 'this product',
    available,
    required,
  };
}

/**
 * Every short product in a failed save, or an empty list when the failure was
 * something else. The body's `shortages` list names them all; an API without it
 * names only the first, in the top-level fields, which reads as a list of 1.
 */
export function readStockShortages(error: unknown): StockShortage[] {
  if (!axios.isAxiosError(error)) return [];
  const body = error.response?.data as Record<string, unknown> | undefined;
  if (error.response?.status !== 400 || body?.code !== 'insufficient_stock') return [];
  if (Array.isArray(body.shortages)) {
    const shortages = body.shortages
      .map((entry) => toShortage(entry && typeof entry === 'object' ? (entry as Record<string, unknown>) : undefined))
      .filter((shortage): shortage is StockShortage => shortage !== null);
    if (shortages.length > 0) return shortages;
  }
  const single = toShortage(body);
  return single ? [single] : [];
}

/** The first shortage in a failed save, or null when the failure was something else. */
export function readStockShortage(error: unknown): StockShortage | null {
  return readStockShortages(error)[0] ?? null;
}

/** How many more units would let the sale go through. */
export function missingQuantity(shortage: StockShortage): number {
  return Math.max(shortage.required - shortage.available, 0);
}

/** Several short items in one sentence, for the ledger page's bill dialog. */
export function shortageListSentence(shortages: StockShortage[]): string {
  const items = shortages.map((shortage) => `${shortage.productName} (${shortage.available} in stock, needs ${shortage.required})`);
  return `Not enough stock for ${shortages.length} items: ${items.join(', ')}.`;
}

/** The page toast for a save refused for low stock. One item keeps today's wording. */
export function stockShortageToast(shortages: StockShortage[]): string {
  if (shortages.length === 1) {
    const shortage = shortages[0];
    return `Not enough stock for ${shortage.productName}. Add stock below and your bill stays as it is.`;
  }
  return `Not enough stock for ${shortages.length} items. Add stock below and your bill stays as it is.`;
}
