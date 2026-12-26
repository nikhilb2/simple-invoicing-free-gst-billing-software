import type { InvoiceFormItem } from './types';

type Line = Pick<InvoiceFormItem, 'productId' | 'typedName' | 'quantity' | 'unit_price' | 'discount_value' | 'description' | 'serials'>;

export function lineRemoval(item: Line, count: number): 'remove' | 'clear' | 'none' {
  if (count > 1) return 'remove';
  return item.productId || item.typedName || item.quantity !== '1' || item.unit_price ||
    item.discount_value || item.description || item.serials.length ? 'clear' : 'none';
}
