import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import TypedItemNotice from './TypedItemNotice';
import type { ItemNotice } from '../typedItem';

const noop = () => {};
const render = (notice: ItemNotice) => renderToStaticMarkup(<TypedItemNotice boxId="invoice-product-2" notice={notice} onAdd={noop} onFocusBox={noop} />);
const unsaved = { kind: 'item-unsaved', name: 'Tata Salt 1kg' } as const;
const button = '<button id="invoice-product-2-fix" type="button" class="link-button link-button--tap line-item__fix">Add “Tata Salt 1kg” as a new item</button>';

/* #1297: the line's text and button under the item box. */
describe('TypedItemNotice', () => {
  it('is a grey hint with the add button before Create invoice: no red, no alert', () => {
    const html = render({ tone: 'hint', problem: unsaved });
    expect(html).toBe(
      '<div id="invoice-product-2-error" class="field-hint line-item__error line-item__error--product line-item__error--rich" role="status">'
      + '<span>“Tata Salt 1kg” isn&#x27;t saved as an item yet.</span>'
      + `${button}</div>`,
    );
    expect(html).not.toContain('field-error');
    expect(html).not.toContain('role="alert"');
  });

  it('is the red error with the same text and the same button after a refused Create invoice', () => {
    const html = render({ tone: 'error', problem: unsaved });
    expect(html).toBe(
      '<div id="invoice-product-2-error" class="field-error field-error--block line-item__error line-item__error--product line-item__error--rich" role="alert">'
      + '<span>“Tata Salt 1kg” isn&#x27;t saved as an item yet.</span>'
      + `${button}</div>`,
    );
  });

  it('cuts a long name to 40 characters in the text and the button', () => {
    const name = 'Fortune Sunlite Refined Sunflower Oil 1L Pouch';
    const html = render({ tone: 'hint', problem: { kind: 'item-unsaved', name } });
    expect(html).toContain('“Fortune Sunlite Refined Sunflower Oil 1L…” isn&#x27;t saved as an item yet.');
    expect(html).toContain('Add “Fortune Sunlite Refined Sunflower Oil 1L…” as a new item');
  });

  it('says "Pick one" with no add button when several items match', () => {
    const html = render({ tone: 'hint', problem: { kind: 'item-ambiguous', name: 'Rice', count: 2 } });
    expect(html).toContain('Pick one: 2 items match “Rice”.');
    expect(html).not.toContain('as a new item');
    /* A button like Add, so the keyboard reaches it too (Naina's must, Vikram's review). */
    expect(html).toContain('<button type="button" class="link-button link-button--tap line-item__fix line-item__pick-one">Pick one');
  });

  it('says "1 item matches" when the name is part of just one item', () => {
    const html = render({ tone: 'hint', problem: { kind: 'item-ambiguous', name: 'Toor', count: 1 } });
    expect(html).toContain('1 item matches “Toor”. Pick it from the list.');
    expect(html).not.toContain('as a new item');
    expect(html).toContain('role="status"');
  });

  it('keeps the empty-box message as a plain error', () => {
    const html = render({ tone: 'error', problem: { kind: 'product' } });
    expect(html).toBe('<small id="invoice-product-2-error" class="field-error field-error--block line-item__error line-item__error--product" role="alert">Pick an item, or type a new name</small>');
  });
});
