import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import StockShortageNotice from './StockShortageNotice';
import { stockShortageToast, type StockShortage } from '../../../features/invoices/stockShortage';

const toorDal = { productId: 11, productName: 'Toor Dal 1kg', available: 0, required: 5 };
const rice = { productId: 12, productName: 'Basmati Rice 5kg', available: 0, required: 2 };
const sugar = { productId: 13, productName: 'Sugar 1kg', available: 0, required: 10 };

function render(shortages: StockShortage[], { editing = false, serials = [] as number[] } = {}) {
  return renderToStaticMarkup(
    <StockShortageNotice
      shortages={shortages}
      editing={editing}
      isSerialTracked={(productId) => serials.includes(productId)}
      onAddStock={() => {}}
    />,
  );
}

function buttons(html: string) {
  return [...html.matchAll(/<button[^>]*>.*?<\/button>/g)].map((match) => match[0]);
}

function text(html: string) {
  return html.replace(/<[^>]+>/g, '');
}

describe('stock shortage notice', () => {
  it('shows nothing when no item is short', () => {
    expect(render([])).toBe('');
  });

  it('keeps the one-item notice exactly as before', () => {
    const html = render([{ ...rice, available: 1, required: 3 }]);
    expect(text(html)).toContain('Only 1 Basmati Rice 5kg in stock. This bill needs 3.');
    expect(text(html)).toContain('Your bill stays as you filled it in. Add the stock, then tap Create invoice again.');
    expect(text(html)).toContain('Don&#x27;t count stock for this item? Turn off &quot;Maintain inventory&quot; in Products &amp; Stock.');
    expect(html).not.toContain('<ul');
    const [button] = buttons(html);
    expect(buttons(html)).toHaveLength(1);
    expect(text(button)).toBe('Add stock for Basmati Rice 5kg');
    expect(button).toContain('data-tour="add-stock"');
    expect(button).toContain('min-height:44px');
    expect(button).toContain('class="button button--secondary"');
  });

  it('keeps the one-item wording for an edited bill', () => {
    const html = render([{ ...rice, available: 1, required: 3 }], { editing: true });
    expect(text(html)).toContain('Only 1 Basmati Rice 5kg in stock. This change needs 3 more.');
    expect(text(html)).toContain('then tap Update invoice again.');
  });

  it('lists all three short items with their stock and need, and one button', () => {
    const html = render([toorDal, rice, sugar]);
    expect(html).toContain('data-testid="stock-shortage"');
    expect(text(html)).toContain('Not enough stock for 3 items on this bill:');
    expect(html).toContain('<ul style="margin:0;padding-left:20px;display:grid;gap:2px">');
    expect(html).toContain('<li><strong>Toor Dal 1kg</strong>: 0 in stock, bill needs 5</li>');
    expect(html).toContain('<li><strong>Basmati Rice 5kg</strong>: 0 in stock, bill needs 2</li>');
    expect(html).toContain('<li><strong>Sugar 1kg</strong>: 0 in stock, bill needs 10</li>');
    expect(text(html)).toContain('Your bill stays as you filled it in. Add the stock, then tap Create invoice again.');
    expect(text(html)).toContain('Don&#x27;t count stock for some of these? Turn off &quot;Maintain inventory&quot; in Products &amp; Stock.');
    const found = buttons(html);
    expect(found).toHaveLength(1);
    expect(text(found[0])).toBe('Add stock for 3 items');
    expect(found[0]).toContain('data-tour="add-stock"');
    expect(found[0]).toContain('min-height:44px');
    // The order of the notice: first line, list, the retry line, button, last line.
    const order = ['Not enough stock for 3 items', '<ul', 'Your bill stays', 'Add stock for 3 items', 'some of these'].map((part) => html.indexOf(part));
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it('says "for this change" when editing a bill', () => {
    expect(text(render([toorDal, rice, sugar], { editing: true }))).toContain('Not enough stock for 3 items for this change:');
  });

  it('gives a serial-numbered item its own button under the main one', () => {
    const html = render([toorDal, rice, sugar], { serials: [12] });
    expect(html).toContain('<li><strong>Basmati Rice 5kg</strong>: 0 in stock, bill needs 2</li>');
    const found = buttons(html).map(text);
    expect(found).toEqual(['Add stock for 2 items', 'Add stock for Basmati Rice 5kg']);
    expect(buttons(html)[1]).not.toContain('data-tour');
  });

  it('leaves the main button out when every short item is serial-numbered', () => {
    const html = render([toorDal, rice], { serials: [11, 12] });
    expect(buttons(html).map(text)).toEqual(['Add stock for Toor Dal 1kg', 'Add stock for Basmati Rice 5kg']);
  });
});

describe('stock shortage toast', () => {
  it('keeps the one-item toast as before', () => {
    expect(stockShortageToast([rice])).toBe('Not enough stock for Basmati Rice 5kg. Add stock below and your bill stays as it is.');
  });

  it('counts the items when several are short', () => {
    expect(stockShortageToast([toorDal, rice, sugar])).toBe('Not enough stock for 3 items. Add stock below and your bill stays as it is.');
  });
});
