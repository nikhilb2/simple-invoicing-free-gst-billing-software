import { describe, expect, it } from 'vitest';
import { matchTypedItem, productsContaining, shortItemName } from './typedItemMatch';

/* #1297: a name typed into a bill line's item box and not picked. */
const products = [
  { id: 1, name: 'Basmati Rice 5kg', sku: 'BASMATI-RICE-5KG' },
  { id: 2, name: 'Brown Rice 1kg', sku: 'BR-1' },
  { id: 3, name: 'Toor Dal 1kg', sku: 'TOOR-DAL-1KG' },
  { id: 4, name: 'Atta 10kg', sku: 'ATTA10' },
  { id: 5, name: 'Atta 10kg', sku: 'ATTA10-B' },
];

describe('matchTypedItem', () => {
  it('picks the one item whose name is the typed text, in any case and with spaces around', () => {
    expect(matchTypedItem('Basmati Rice 5kg', products)).toEqual({ kind: 'exact', product: products[0] });
    expect(matchTypedItem('basmati rice 5kg', products)).toEqual({ kind: 'exact', product: products[0] });
    expect(matchTypedItem('  BASMATI RICE 5KG  ', products)).toEqual({ kind: 'exact', product: products[0] });
  });

  it('picks by SKU, and by the box label "Name (SKU)"', () => {
    expect(matchTypedItem('toor-dal-1kg', products)).toEqual({ kind: 'exact', product: products[2] });
    expect(matchTypedItem('Brown Rice 1kg (BR-1)', products)).toEqual({ kind: 'exact', product: products[1] });
  });

  it('says none when nothing is saved under the name', () => {
    expect(matchTypedItem('Tata Salt 1kg', products)).toEqual({ kind: 'none' });
    expect(matchTypedItem('Tata Salt 1kg', [])).toEqual({ kind: 'none' });
  });

  it('says several when the text is part of two or more items and none exactly', () => {
    expect(matchTypedItem('Rice', products)).toEqual({ kind: 'several', count: 2 });
    expect(matchTypedItem(' rice ', products)).toEqual({ kind: 'several', count: 2 });
  });

  it('says several when two items have exactly that name', () => {
    expect(matchTypedItem('atta 10kg', products)).toEqual({ kind: 'several', count: 2 });
  });

  it('treats a part of only one item as that item to pick, not a new name: "Toor"', () => {
    expect(matchTypedItem('Toor', products)).toEqual({ kind: 'several', count: 1 });
  });

  it('counts an item once when it comes from both the server and the loaded list', () => {
    expect(matchTypedItem('basmati rice 5kg', [products[0], ...products])).toEqual({ kind: 'exact', product: products[0] });
    expect(productsContaining('rice', [products[0], ...products])).toHaveLength(2);
  });

  it('has nothing to say about an empty box', () => {
    expect(matchTypedItem('   ', products)).toEqual({ kind: 'empty' });
  });
});

describe('shortItemName', () => {
  it('keeps names up to 40 characters and cuts longer ones to 40 and "…"', () => {
    expect(shortItemName(' Tata Salt 1kg ')).toBe('Tata Salt 1kg');
    const forty = 'A'.repeat(40);
    expect(shortItemName(forty)).toBe(forty);
    expect(shortItemName(`${forty}BCD`)).toBe(`${forty}…`);
  });
});
