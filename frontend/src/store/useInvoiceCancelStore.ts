import { create } from 'zustand';
import type { Product } from '../types/api';

type StockLine = { product_id: number };
type StockProduct = Pick<Product, 'id' | 'maintain_inventory'>;

type InvoiceCancelState = {
  pendingCancelId: number | null;
  pendingCancelNumber: string | null;
  /* What the cancelled invoice billed, so the toast only says stock was put back when it was. */
  pendingCancelLines: StockLine[] | null;
  pendingCancelProducts: StockProduct[] | null;
  /* Sale or purchase: cancelling moves stock in opposite directions. */
  pendingCancelVoucherType: 'sales' | 'purchase' | null;
  /* The bill carries a monthly repeat (#1225): cancelling it ends the series. */
  pendingCancelRepeats: boolean;
  requestCancel: (
    invoiceId: number,
    invoiceNumber?: string | null,
    stock?: { lines: StockLine[]; products: StockProduct[]; voucherType?: 'sales' | 'purchase'; repeats?: boolean },
  ) => void;
  dismissCancel: () => void;
};

export const useInvoiceCancelStore = create<InvoiceCancelState>((set) => ({
  pendingCancelId: null,
  pendingCancelNumber: null,
  pendingCancelLines: null,
  pendingCancelProducts: null,
  pendingCancelVoucherType: null,
  pendingCancelRepeats: false,
  requestCancel: (invoiceId, invoiceNumber, stock) =>
    set({
      pendingCancelId: invoiceId,
      pendingCancelNumber: invoiceNumber ?? null,
      pendingCancelLines: stock?.lines ?? null,
      pendingCancelProducts: stock?.products ?? null,
      pendingCancelVoucherType: stock?.voucherType ?? null,
      pendingCancelRepeats: stock?.repeats ?? false,
    }),
  dismissCancel: () =>
    set({
      pendingCancelId: null,
      pendingCancelNumber: null,
      pendingCancelLines: null,
      pendingCancelProducts: null,
      pendingCancelVoucherType: null,
      pendingCancelRepeats: false,
    }),
}));
