import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import ComboboxCreateRow from './ComboboxCreateRow';
import LedgerCombobox from './LedgerCombobox';
import ProductCombobox from './ProductCombobox';

const noop = () => undefined;
const text = (html: string) => html.replace(/<!-- -->/g, '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
const source = (file: string) => readFileSync(fileURLToPath(new URL(file, import.meta.url)), 'utf8');

describe('ComboboxCreateRow, the add row of issue 1272', () => {
  it('is an option with the "+ Add new" label, pinned to the bottom, 44 px tall, on one line', () => {
    const html = renderToString(<ComboboxCreateRow id="box-option-2" label={'Add new item "Basmati"'} active={false} divider onCreate={noop} />);
    expect(html).toMatch(/^<li id="box-option-2" role="option" aria-selected="false" data-combobox-create=""/);
    expect(text(html)).toBe('+ Add new item &quot;Basmati&quot;');
    expect(html).toContain('position:sticky;bottom:0');
    expect(html).toContain('min-height:44px');
    expect(html).toContain('padding:8px 12px');
    expect(html).toContain('font-weight:600');
    expect(html).toContain('background:var(--surface);color:var(--accent)');
    expect(html).toContain('border-top:1px solid var(--border)');
    expect(html).toContain('white-space:nowrap;overflow:hidden;text-overflow:ellipsis');
  });

  it('takes the accent colours when highlighted', () => {
    const html = renderToString(<ComboboxCreateRow id="box-option-0" label="Add new customer" active divider={false} onCreate={noop} />);
    expect(html).toContain('aria-selected="true"');
    expect(html).toContain('background:var(--accent);color:var(--on-accent)');
    expect(html).not.toContain('border-top');
    expect(text(html)).toBe('+ Add new customer');
  });
});

// The repo's unit tests render on the server only (no DOM), so an open list
// can't be rendered here; these check that each combobox ends its matches list
// with the add row. The browser check in the PR covers the open list.
describe.each([
  ['ProductCombobox', './ProductCombobox.tsx'],
  ['LedgerCombobox', './LedgerCombobox.tsx'],
])('%s with matches', (_name, file) => {
  const code = source(file);

  it('ends the matches list with the add row, whose index is the match count', () => {
    expect(code).toMatch(/\{suggestions\.map\([\s\S]*?\)\)\}\s*\{create && \(\s*<ComboboxCreateRow id=\{`\$\{id\}-option-\$\{createIndex\}`\} label=\{create\.label\} active=\{activeIndex === createIndex\} divider onCreate=\{handleCreate\} \/>\s*\)\}\s*<\/ul>/);
    expect(code).toContain('const createIndex = suggestions.length;');
  });

  it('no longer hides the add row while something matches', () => {
    expect(code).not.toContain('matchCount');
    expect(code).toContain('createOption({ query, typed: typed || !value, canCreate: Boolean(onCreateNew)');
  });

  it('keeps the arrow keys and Enter on the shared helpers', () => {
    expect(code).toContain('reachableRows(suggestions.length, Boolean(create)) - 1');
    expect(code).toMatch(/enterAction\(activeIndex, suggestions\.length, Boolean\(create\)/);
  });
});

describe('closed boxes stay quiet', () => {
  it('render no add row before the list opens', () => {
    const product = renderToString(<ProductCombobox id="p" products={[]} value="" onChange={noop} onCreateNew={noop} noun="item" />);
    const ledger = renderToString(<LedgerCombobox id="l" ledgers={[]} value="" onChange={noop} onCreateNew={noop} noun="customer" keepEnabledWhenEmpty />);
    expect(product).not.toContain('Add new');
    expect(ledger).not.toContain('Add new');
  });
});

describe('the invoice form', () => {
  it('calls a product an "item" in its line box, matching "Search or add an item"', () => {
    const view = source('../pages/invoices/InvoicesPageView.tsx');
    expect(view).toMatch(/onCreateNew=\{\(name\) => openProductCreateFromLine\(name, item\.id, sheetPriceFromLine\(item, isSaleLike\)\)\}\s*noun="item"\s*placeholder="Search or add an item"/);
  });
});
