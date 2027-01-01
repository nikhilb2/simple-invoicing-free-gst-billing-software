import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import StockUpdateModal from './StockUpdateModal';
import { stockAdjustmentHint } from '../../../features/invoices/stockAddRows';
import { StockAddRowsView } from './StockAddSheet';
import type { StockUpdateStart } from '../../../store/useInvoiceComposerStore';

/* Server rendering reads the store's initial state, where the dialog is closed,
   so the store is swapped for one that has it open with a chosen start. */
const store = vi.hoisted(() => ({
  state: {
    showStockUpdateModal: true,
    stockUpdateStart: null as StockUpdateStart | null,
    stockShortages: [],
    setStockShortages: () => {},
    closeStockUpdateModal: () => {},
    setFeedbackError: () => {},
    setFeedbackSuccess: () => {},
  },
}));
vi.mock('../../../store/useInvoiceComposerStore', () => {
  const useInvoiceComposerStore = (selector: (current: typeof store.state) => unknown) => selector(store.state);
  useInvoiceComposerStore.getState = () => store.state;
  return { useInvoiceComposerStore };
});

const toorDal = { productId: 11, productName: 'Toor Dal 1kg', available: 0, required: 5 };
const rice = { productId: 12, productName: 'Basmati Rice 5kg', available: 0, required: 2 };
const sugar = { productId: 13, productName: 'Sugar 1kg', available: 0, required: 10 };

function renderModal(start: StockUpdateStart | null) {
  store.state.stockUpdateStart = start;
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <StockUpdateModal />
    </QueryClientProvider>,
  );
}

function text(html: string) {
  return html.replace(/<[^>]+>/g, '');
}

beforeEach(() => {
  store.state.stockUpdateStart = null;
});

describe('one-item Update stock sheet', () => {
  it('says what the pre-filled number means when opened from the notice', () => {
    const html = renderModal({ productId: 12, quantity: 2, shortages: [rice] });
    expect(html).toContain('Update stock');
    expect(html).toContain('<div>2 is just what this bill needs, so Basmati Rice 5kg will be at 0 after you create it. Add more if you have more on hand.</div>');
    expect(html).toContain('<div>Use a negative number (like -5) to remove stock.</div>');
    expect(html).not.toContain('Use positive numbers');
  });

  it('keeps the old hint when opened from anywhere else', () => {
    for (const start of [null, { productId: 12, quantity: 1 }]) {
      const html = renderModal(start);
      expect(html).toContain('<div class="field-hint">Use positive numbers to increase stock, negative numbers (like -5) to decrease stock.</div>');
      expect(html).not.toContain('just what this bill needs');
    }
  });

  it('keeps its first line on the pre-filled number', () => {
    expect(stockAdjustmentHint({ productId: 11, quantity: 5, shortages: [toorDal] })[0]).toBe(
      '5 is just what this bill needs, so Toor Dal 1kg will be at 0 after you create it. Add more if you have more on hand.',
    );
  });
});

describe('Add stock sheet with a row per item', () => {
  it('opens with one row per item, each pre-filled with its shortfall', () => {
    const html = renderModal({ productId: 11, quantity: 5, shortages: [toorDal, rice, sugar] });
    expect(html).toContain('class="modal-overlay"');
    expect(html).toContain('<p class="eyebrow">Inventory</p>');
    expect(html).toContain('<h2 id="stock-modal-title" class="nav-panel__title">Add stock</h2>');
    expect(text(html)).toContain('Each number is just what this bill needs, so these items will be at 0 after you create it. Add more if you have more on hand.');
    expect(html).not.toContain('modal-stock-product');
    expect(html).toContain('style="display:grid;grid-template-columns:1fr 96px;gap:12px;align-items:center"');
    for (const [id, name, hint, value] of [
      [11, 'Toor Dal 1kg', '0 in stock · bill needs 5', '5'],
      [12, 'Basmati Rice 5kg', '0 in stock · bill needs 2', '2'],
      [13, 'Sugar 1kg', '0 in stock · bill needs 10', '10'],
    ]) {
      expect(html).toContain(`<label for="modal-stock-add-${id}" style="font-weight:600">${name}</label>`);
      expect(html).toContain(`class="field-hint" style="margin:0">${hint}</div>`);
      const input = html.match(new RegExp(`<input id="modal-stock-add-${id}"[^>]*>`))?.[0] ?? '';
      expect(input).toContain('class="input"');
      expect(input).toContain('inputMode="decimal"');
      expect(input).toContain('width:96px;min-height:44px;text-align:right');
      expect(input).toContain(`value="${value}"`);
    }
    expect(text(html)).toContain('Cancel');
    expect(html).toMatch(/<button data-tour="save-stock" class="button button--primary"[^>]*>Add stock<\/button>/);
  });

  function renderRows(overrides: Partial<Parameters<typeof StockAddRowsView>[0]>) {
    return renderToStaticMarkup(
      <StockAddRowsView
        shortages={[toorDal, rice, sugar]}
        values={{ 11: '5', 12: '2', 13: '10' }}
        added={new Set()}
        rowErrors={{}}
        formError=""
        submitting={false}
        onChange={() => {}}
        onCancel={() => {}}
        onSubmit={() => {}}
        {...overrides}
      />,
    );
  }

  it('shows the negative-number message under that row only', () => {
    const html = renderRows({ rowErrors: { 12: 'Enter 0 or more. To remove stock, use Update stock in Products & Stock.' } });
    expect(html).toContain('<div id="modal-stock-add-12-error" class="form-error" role="alert" style="margin-top:6px">Enter 0 or more. To remove stock, use Update stock in Products &amp; Stock.</div>');
    expect(html.match(/<input id="modal-stock-add-12"[^>]*>/)?.[0]).toContain('aria-invalid="true"');
    expect(html).not.toContain('modal-stock-add-11-error');
  });

  it('shows the all-zero message in the error spot', () => {
    expect(renderRows({ formError: 'Enter how many to add for at least one item.' })).toContain(
      '<div class="form-error" role="alert">Enter how many to add for at least one item.</div>',
    );
  });

  it('marks saved rows Added and locks their boxes after a failed add', () => {
    const html = renderRows({ added: new Set([11]), formError: 'Product not found' });
    expect(html).toContain('0 in stock · bill needs 5 · Added');
    expect(html.match(/<input id="modal-stock-add-11"[^>]*>/)?.[0]).toContain('disabled=""');
    expect(html.match(/<input id="modal-stock-add-12"[^>]*>/)?.[0]).not.toContain('disabled');
    expect(html).toContain('<div class="form-error" role="alert">Product not found</div>');
  });

  it('reads Adding stock and is disabled while it saves', () => {
    expect(renderRows({ submitting: true })).toMatch(/<button data-tour="save-stock" class="button button--primary" disabled=""[^>]*>Adding stock\.\.\.<\/button>/);
  });
});
