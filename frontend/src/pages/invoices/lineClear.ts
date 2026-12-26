import { createItem, type InvoiceFormItem } from './types';

/**
 * True when a line still matches a fresh `createItem()`: no picked product,
 * no typed text in the item box, quantity 1, and blank price, discount, note
 * and serials (#1934).
 */
export type EmptyCheckableLineItem = Pick<
  InvoiceFormItem,
  'productId' | 'quantity' | 'unit_price' | 'description' | 'discount_value' | 'serials' | 'typedName'
>;

export function isLineItemEmpty(item: EmptyCheckableLineItem): boolean {
  return (
    !item.productId &&
    !(item.typedName?.trim()) &&
    item.quantity === '1' &&
    !item.unit_price &&
    !item.discount_value &&
    !item.description &&
    item.serials.length === 0
  );
}

export type RemoveOrClearResult = {
  items: InvoiceFormItem[];
  clearedId: number | null;
  replacementId: number | null;
};

/**
 * When the bill has two or more lines, remove the target line.
 * When it has only one line: if it has content, replace it with a fresh
 * `createItem(newId)` so per-line state (notices, errors, serials, rate notes)
 * resets cleanly; if it is already empty, leave it unchanged (#1934).
 */
export function removeOrClearLineItem(
  items: InvoiceFormItem[],
  id: number,
  allocId: () => number,
): RemoveOrClearResult {
  if (items.length > 1) {
    return {
      items: items.filter((item) => item.id !== id),
      clearedId: null,
      replacementId: null,
    };
  }
  const only = items[0];
  if (!only || only.id !== id || isLineItemEmpty(only)) {
    return { items, clearedId: null, replacementId: null };
  }
  const nextId = allocId();
  return {
    items: [createItem(nextId)],
    clearedId: id,
    replacementId: nextId,
  };
}
