import { readFileSync } from 'node:fs';
import type { ReactElement } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test, vi } from 'vitest';
import CatalogueTable, { NameButton, PriceButton, TurnOnStockButton } from './CatalogueTable';
import ProductFormModal from './ProductFormModal';
import { cancelsRowEdit } from './types';
import { isNoAnswerError, SAVE_FAILED_MESSAGE } from '../../utils/saveFeedback';
import { AxiosError } from 'axios';
import type { CatalogueRow } from './types';

/* No DOM here, so the cells are read as markup and their handlers are called
   straight off the element they return. */

function row(overrides: Partial<CatalogueRow> = {}): CatalogueRow {
  return {
    id: 7,
    sku: 'COTTON-DUPATTA',
    name: 'Cotton Dupatta',
    description: null,
    hsn_sac: '',
    purchase_price: 0,
    selling_price: 0,
    current_stock: 0,
    reorder_level: 0,
    status: 'inactive',
    unit: 'Pieces',
    gst_rate: 5,
    track_serials: false,
    maintain_inventory: false,
    allow_decimal: false,
    is_producable: false,
    production_cost: null,
    date_added: '2026-04-01',
    last_sold_at: null,
    ...overrides,
  } as CatalogueRow;
}

function onClickOf(element: ReactElement): () => void {
  const props = element.props as { onClick?: () => void };
  if (!props.onClick) throw new Error('element has no onClick');
  return props.onClick;
}

const noop = () => {};

function renderTable(rows: CatalogueRow[], overrides: Record<string, unknown> = {}) {
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <CatalogueTable
        rows={rows}
        loading={false}
        currencyCode="INR"
        sortBy="name"
        sortOrder="asc"
        onSort={noop}
        highlightId={null}
        editingId={null}
        editValues={null}
        savingId={null}
        rowError=""
        onEditChange={noop}
        onStartEdit={noop}
        onCancelEdit={noop}
        onSaveEdit={noop}
        onAdjustStock={noop}
        onOpenSerials={noop}
        onConfigureBom={noop}
        onOpenFullEdit={noop}
        onDuplicate={noop}
        onDelete={noop}
        {...overrides}
      />
    </QueryClientProvider>,
  );
}

describe('price cell', () => {
  test('click starts the row editor on the selling price', () => {
    const onStartEdit = vi.fn();
    const r = row();
    onClickOf(PriceButton({ row: r, amount: '₹0.00', onStartEdit }))();
    expect(onStartEdit).toHaveBeenCalledWith(r, 'selling_price');
  });

  test('is a button named with the product and the amount, with a pencil', () => {
    const html = renderTable([row()]);
    expect(html).toContain(
      '<button type="button" class="catalogue-cell-button catalogue-price-button" aria-label="Edit selling price for Cotton Dupatta, currently ₹0.00">',
    );
    expect(html).toContain('catalogue-price-button__pencil');
  });
});

describe('Not tracked · Turn on', () => {
  test('click opens the full form with focus on the stock checkbox', () => {
    const onOpen = vi.fn();
    const r = row();
    onClickOf(TurnOnStockButton({ row: r, onOpen }))();
    expect(onOpen).toHaveBeenCalledWith(r, 'stock');
  });

  test('is a real button with the right name and no hover title', () => {
    const html = renderTable([row()]);
    expect(html).toContain('aria-label="Turn on stock counting for Cotton Dupatta"');
    expect(html).toContain('Not tracked · <strong>Turn on</strong>');
    expect(html).not.toContain('Stock is not maintained');
  });

  test('a counted product still gets the stock adjust button, not Turn on', () => {
    const html = renderTable([row({ maintain_inventory: true, status: 'active', current_stock: 25 })]);
    expect(html).toContain('aria-label="Adjust stock for Cotton Dupatta, currently 25 Pieces"');
    expect(html).not.toContain('Turn on stock counting');
  });
});

describe('product name', () => {
  test('click opens the full form without asking for a focus target', () => {
    const onOpen = vi.fn();
    const r = row();
    onClickOf(NameButton({ row: r, onOpen }))();
    expect(onOpen).toHaveBeenCalledWith(r);
  });

  test('is a text button in the table', () => {
    expect(renderTable([row()])).toContain(
      '<button type="button" class="catalogue-cell__name">Cotton Dupatta</button>',
    );
  });
});

describe('row editor', () => {
  test('the selling price input is there to take focus', () => {
    const html = renderTable([row()], {
      editingId: 7,
      editFocus: 'selling_price',
      editValues: {
        name: 'Cotton Dupatta',
        sku: 'COTTON-DUPATTA',
        selling_price: '0',
        purchase_price: '0',
        reorder_level: '0',
        gst_rate: '5',
      },
    });
    expect(html).toContain('aria-label="Selling price"');
  });

  test('Esc cancels the edit, unless it is saving', () => {
    expect(cancelsRowEdit('Escape', false)).toBe(true);
    expect(cancelsRowEdit('Escape', true)).toBe(false);
    expect(cancelsRowEdit('Enter', false)).toBe(false);
  });

  test('the editing row listens for keys', () => {
    const src = readFileSync(new URL('./CatalogueTable.tsx', import.meta.url), 'utf8');
    expect(src).toContain('cancelsRowEdit(e.key, saving)');
  });
});

describe('full form focus', () => {
  const props = { onCancel: noop, onSaved: noop, onNeedsSerialBackfill: noop, onConfigureBom: noop };

  test('shows the stock checkbox the cell points at', () => {
    const html = renderToStaticMarkup(
      <ProductFormModal row={row()} initialFocus="stock" {...props} />,
    );
    expect(html).toContain('Keep count of stock for this product');
  });

  test('stock adjust dialog uses the same wording as the checkbox', () => {
    const src = readFileSync(new URL('./StockAdjustModal.tsx', import.meta.url), 'utf8');
    expect(src).not.toContain('Turn on Maintain inventory');
    expect(src).toContain('Keep count of stock');
  });
});

describe('styles', () => {
  const css = readFileSync(new URL('../../styles.css', import.meta.url), 'utf8');

  test('buttons in not-stocked rows stay at full opacity', () => {
    expect(css).toMatch(
      /\.catalogue-row--inactive td\.catalogue-table__stock,\s*\.catalogue-row--inactive td\.catalogue-table__figure \{\s*opacity: 1;/,
    );
  });

  test('stock and price cells carry the classes that rule needs', () => {
    const html = renderTable([row()]);
    expect(html).toContain('catalogue-table__num catalogue-table__stock');
    expect(html).toContain('catalogue-table__num catalogue-table__figure');
  });

  test('hover tint, hidden pencil and touch rules', () => {
    expect(css).toMatch(/\.catalogue-cell-button:hover \{\s*background: rgb\(var\(--rgb-accent\) \/ 0\.08\);/);
    expect(css).toMatch(/\.catalogue-price-button__pencil \{[^}]*opacity: 0;/);
    expect(css).toMatch(
      /\.catalogue-price-button:focus-visible \.catalogue-price-button__pencil \{\s*opacity: 1;/,
    );
    expect(css).toMatch(
      /@media \(max-width: 767px\), \(hover: none\) \{\s*\.catalogue-price-button__pencil \{\s*opacity: 1;/,
    );
  });

  test('44px targets at 767px and below, 34px above', () => {
    expect(css).toMatch(/\.catalogue-cell-button \{[^}]*min-height: 34px;/);
    expect(css).toMatch(
      /@media \(max-width: 767px\) \{\s*\.catalogue-cell-button,\s*\.catalogue-cell__name \{\s*min-height: 44px;\s*\}\s*\.catalogue-cell-button \{\s*min-width: 44px;/,
    );
  });

  test('Turn on and the pencil use --accent, not --accent-deep (4.5:1 on dark)', () => {
    expect(css).toMatch(/\.catalogue-price-button__pencil \{[^}]*color: var\(--accent\);/);
    expect(css).toMatch(/\.catalogue-turn-on strong \{[^}]*color: var\(--accent\);/);
    expect(css).not.toMatch(/\.catalogue-price-button__pencil \{[^}]*--accent-deep/);
    expect(css).not.toMatch(/\.catalogue-turn-on strong \{[^}]*--accent-deep/);
  });

  test('not-stocked name button is full opacity on focus-visible, dimmed at rest', () => {
    expect(css).toMatch(
      /\.catalogue-row--inactive \.catalogue-cell__product > \* \{\s*opacity: 0\.55;/,
    );
    expect(css).toMatch(
      /\.catalogue-row--inactive \.catalogue-cell__product > \.catalogue-cell__name:focus-visible \{\s*opacity: 1;/,
    );
    // The wrapper itself must not be dimmed, or the child cannot escape it.
    expect(css).not.toMatch(/\.catalogue-row--inactive td:first-child > \*\s*\{/);
  });
});

describe('phone rows', () => {
  const css = readFileSync(new URL('../../styles.css', import.meta.url), 'utf8');
  const src = readFileSync(new URL('./CatalogueTable.tsx', import.meta.url), 'utf8');
  const page = readFileSync(new URL('../CataloguePage.tsx', import.meta.url), 'utf8');
  const editing = {
    editingId: 7,
    editFocus: 'selling_price',
    editValues: {
      name: 'Cotton Dupatta',
      sku: 'COTTON-DUPATTA',
      selling_price: '450',
      purchase_price: '0',
      reorder_level: '0',
      gst_rate: '5',
    },
  };

  test('PriceButton shows the word Price and the amount', () => {
    const html = renderToStaticMarkup(
      PriceButton({ row: row(), amount: '₹450.00', onStartEdit: noop }),
    );
    expect(html).toContain('<span class="catalogue-cell-label">Price</span>');
    expect(html).toContain('<span>₹450.00</span>');
    expect(html.indexOf('label">Price</span>')).toBeLessThan(html.indexOf('<span>₹450.00'));
  });

  test('the stock pill carries the word Stock before the number', () => {
    const html = renderTable([row({ maintain_inventory: true, status: 'active', current_stock: 12 })]);
    expect(html).toMatch(
      /catalogue-cell-label">Stock<\/span><span class="catalogue-stock__value">12<\/span>/,
    );
  });

  test('a not-tracked row shows Turn on without an extra Stock word', () => {
    const html = renderTable([row()]);
    expect(html).not.toContain('catalogue-cell-label">Stock');
    expect(html).toContain('Not tracked · <strong>Turn on</strong>');
  });

  test('the Selling header has a phone word, Price, and keeps Selling on desktop', () => {
    const html = renderTable([row()]);
    expect(html).toContain('<span class="catalogue-sort__desktop">Selling</span>');
    expect(html).toContain('<span class="catalogue-sort__phone">Price</span>');
  });

  test('the table keeps its roles when the CSS turns it into blocks', () => {
    const html = renderTable([row()]);
    expect(html).toContain('<table class="catalogue-table" role="table">');
    expect(html).toContain('<thead role="rowgroup">');
    expect(html).toContain('<tbody role="rowgroup">');
    expect(html).toContain('role="columnheader"');
    expect(html).toContain('role="row"');
    expect(html).toContain('role="cell"');
    expect(html).not.toMatch(/<(td|th|tr)(?![^>]*role=)/);
  });

  test('the editor fields each have a visible label and keep their aria-labels', () => {
    const html = renderTable([row()], editing);
    for (const text of ['Product name', 'SKU', 'Selling price (₹)']) {
      expect(html).toContain(`<span class="catalogue-edit-field__label">${text}</span>`);
    }
    expect(html).toContain('aria-label="Selling price"');
    expect(html).toContain('Stock </span>0<span class="catalogue-cell-label"> (changed from the list)');
  });

  test('the error sits under the buttons, as an alert', () => {
    const html = renderTable([row()], { ...editing, rowError: SAVE_FAILED_MESSAGE });
    expect(html.indexOf('Cancel')).toBeLessThan(html.indexOf('role="alert"'));
    expect(html).toContain(SAVE_FAILED_MESSAGE);
  });

  test('Save reads Saving… and both buttons are disabled while saving', () => {
    const html = renderTable([row()], { ...editing, savingId: 7 });
    expect(html).toContain('Saving…');
    expect(html.match(/disabled=""/g)).toHaveLength(2);
  });

  test('a request with no answer shows the standard line; a server answer does not', () => {
    expect(SAVE_FAILED_MESSAGE).toBe('Couldn’t save. Check your internet and try again.');
    expect(isNoAnswerError(new AxiosError('Network Error'))).toBe(true);
    expect(isNoAnswerError(new Error('x'))).toBe(false);
    expect(page).toContain('isNoAnswerError(err) ? SAVE_FAILED_MESSAGE');
  });

  test('the price input scrolls to the middle on phones, and focus returns to Price', () => {
    expect(src).toContain("window.matchMedia('(max-width: 720px)').matches");
    expect(src).toContain("scrollIntoView({ block: 'center' })");
    expect(src).toContain('.catalogue-price-button');
  });

  test('after a save the old rows stay and focus waits for the reload to finish', () => {
    expect(src).toContain('refreshing');
    expect(src).toContain('editingId !== null || loading || refreshing');
    expect(page).toContain('keepRowsOnReload');
    expect(page).toContain('setRefreshing(true)');
  });

  test('phone CSS: stacked rows, 44px editor fields at 16px, labels only on phones', () => {
    expect(css).toMatch(
      /\.catalogue-cell-label,\s*\.catalogue-edit-field__label,\s*\.catalogue-sort__phone \{\s*display: none;/,
    );
    expect(css).toMatch(/\.catalogue-row--editing \.input--grid \{\s*min-height: 44px;\s*font-size: 1rem;/);
    expect(css).toMatch(/\.catalogue-row__error \{\s*text-align: left;/);
    expect(css).toMatch(/\.catalogue-stock \{\s*min-height: 44px;/);
    expect(css).not.toMatch(/\.catalogue-scroll-hint \{\s*display: block/);
    expect(css).toMatch(
      /\.catalogue-row:hover td,\s*\.catalogue-row:hover td:first-child \{\s*background: none;/,
    );
  });
});
