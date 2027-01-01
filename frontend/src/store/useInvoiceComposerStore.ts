import { create } from 'zustand';
import { captureEvent } from '../lib/analytics';
import type { StockShortage } from '../features/invoices/stockShortage';
import type { Product } from '../types/api';

/** Where the Update stock dialog starts when it is opened from a stock error. */
export type StockUpdateStart = {
  productId: number;
  quantity: number;
  /** Opened from the "not enough stock" notice, for these items. One item keeps the
      one-product form and says what the pre-filled number means; two or more open
      the Add stock sheet with a row per item. */
  shortages?: StockShortage[];
};

type InvoiceComposerStore = {
  stockUpdateStart: StockUpdateStart | null;
  /** The products the last save ran short of, until stock is added or the form is cleared. Empty when none. */
  stockShortages: StockShortage[];
  setStockShortages: (stockShortages: StockShortage[]) => void;
  selectedLedgerId: string;
  showLedgerCreateModal: boolean;
  /** Name to prefill in the add-customer sheet, from text typed into the Customer box. */
  ledgerCreateName: string;
  showProductCreateModal: boolean;
  /** Name to prefill in the quick-add form, from text typed into a line's product box. */
  productCreateName: string;
  /** Unit price to prefill, from the price typed on that line (#1297). */
  productCreatePrice: string;
  /** The line that asked for the new product, so it lands there. Null for the page buttons. */
  productCreateLineId: number | null;
  /** Opened from a line's "Add … as a new item" button: after Save, focus moves to the next such line (#1297). */
  productCreateFromFix: boolean;
  /** A product just saved from the quick-add form, waiting for the composer to put it on a line. */
  createdProduct: Product | null;
  setCreatedProduct: (product: Product | null) => void;
  showStockUpdateModal: boolean;
  feedbackError: string;
  feedbackSuccess: string;
  setSelectedLedgerId: (selectedLedgerId: string) => void;
  openLedgerCreateModal: (name?: string) => void;
  closeLedgerCreateModal: () => void;
  openProductCreateModal: () => void;
  openProductCreateFromLine: (name: string, lineId: number, price?: string, fromFix?: boolean) => void;
  closeProductCreateModal: () => void;
  openStockUpdateModal: (start?: StockUpdateStart) => void;
  closeStockUpdateModal: () => void;
  setFeedbackError: (feedbackError: string) => void;
  setFeedbackSuccess: (feedbackSuccess: string) => void;
  clearFeedback: () => void;
  clearFeedbackError: () => void;
  clearFeedbackSuccess: () => void;
};

export const useInvoiceComposerStore = create<InvoiceComposerStore>((set, get) => ({
  selectedLedgerId: '',
  showLedgerCreateModal: false,
  ledgerCreateName: '',
  showProductCreateModal: false,
  productCreateName: '',
  productCreatePrice: '',
  productCreateLineId: null,
  productCreateFromFix: false,
  createdProduct: null,
  setCreatedProduct: (createdProduct) => set({ createdProduct }),
  showStockUpdateModal: false,
  stockUpdateStart: null,
  stockShortages: [],
  setStockShortages: (stockShortages) => set({ stockShortages }),
  feedbackError: '',
  feedbackSuccess: '',
  setSelectedLedgerId: (selectedLedgerId) => set({ selectedLedgerId }),
  openLedgerCreateModal: (name) => {
    if (get().showLedgerCreateModal) return;
    // A click handler passes its event here: only a string is a name.
    set({ showLedgerCreateModal: true, ledgerCreateName: typeof name === 'string' ? name : '' });
    captureEvent('ledger_quick_create_opened');
  },
  closeLedgerCreateModal: () => set({ showLedgerCreateModal: false }),
  openProductCreateModal: () => set({ showProductCreateModal: true, productCreateName: '', productCreatePrice: '', productCreateLineId: null, productCreateFromFix: false }),
  openProductCreateFromLine: (name, lineId, price = '', fromFix = false) => set({
    showProductCreateModal: true,
    productCreateName: name,
    productCreatePrice: price.trim(),
    productCreateLineId: lineId,
    productCreateFromFix: fromFix,
  }),
  closeProductCreateModal: () => set({ showProductCreateModal: false }),
  openStockUpdateModal: (start) => set({ showStockUpdateModal: true, stockUpdateStart: start ?? null }),
  closeStockUpdateModal: () => set({ showStockUpdateModal: false, stockUpdateStart: null }),
  setFeedbackError: (feedbackError) => set({ feedbackError, feedbackSuccess: '' }),
  setFeedbackSuccess: (feedbackSuccess) => set({ feedbackSuccess, feedbackError: '' }),
  clearFeedback: () => set({ feedbackError: '', feedbackSuccess: '' }),
  clearFeedbackError: () => set({ feedbackError: '' }),
  clearFeedbackSuccess: () => set({ feedbackSuccess: '' }),
}));
