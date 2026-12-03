import { matchTypedItem } from '../../components/typedItemMatch';

/**
 * A bill line whose item box holds a typed name with no item picked (#1297).
 * Pure, so the rules can be tested without a DOM.
 */

/**
 * What the page found for the name the line's box was left with. `pending`
 * while the server is asked (a long catalogue is only partly loaded); nothing
 * shows until it answers.
 */
export type TypedItemCheck =
  | { name: string; result: 'pending' }
  | { name: string; result: 'unsaved' }
  | { name: string; result: 'several'; count: number };

/** The item box's problem, or null when an item is picked or the line is not checked. */
export type ItemProblem =
  /** Nothing typed: "Pick an item, or type a new name". */
  | { kind: 'product' }
  /** Typed, not saved: the text and the "Add … as a new item" button. */
  | { kind: 'item-unsaved'; name: string }
  /** Typed, part of several items: "Pick one: N items match …". */
  | { kind: 'item-ambiguous'; name: string; count: number }
  /** Typed and not checked yet (being typed, or the server has not answered): nothing under the line. */
  | { kind: 'item-pending' };

export function itemProblem(productId: string, typedName: string | undefined, check: TypedItemCheck | undefined): ItemProblem | null {
  if (productId) return null;
  const name = (typedName ?? '').trim();
  if (!name) return { kind: 'product' };
  if (!check || check.name !== name || check.result === 'pending') return { kind: 'item-pending' };
  if (check.result === 'several') return { kind: 'item-ambiguous', name, count: check.count };
  return { kind: 'item-unsaved', name };
}

/**
 * What shows under the item box. Before Create invoice a typed name the box
 * was left with is a grey hint; once Create invoice was refused for the line,
 * the same text and button are the red error. An empty box only says something
 * after a refused Create invoice, as before.
 */
export type ItemNotice =
  | { tone: 'hint' | 'error'; problem: Extract<ItemProblem, { kind: 'item-unsaved' | 'item-ambiguous' }> }
  | { tone: 'error'; problem: { kind: 'product' } };

export function itemNotice(problem: ItemProblem | null, refused: boolean): ItemNotice | null {
  if (!problem || problem.kind === 'item-pending') return null;
  if (problem.kind === 'product') return refused ? { tone: 'error', problem } : null;
  return { tone: refused ? 'error' : 'hint', problem };
}

/**
 * After the sheet saved an item from a line's "Add … as a new item" button, the
 * line to go to next: the first one after it that still offers the button,
 * else the first one before it. Null when none is left.
 */
export function nextUnsavedLineId(lines: readonly { id: number; unsaved: boolean }[], fromId: number): number | null {
  const from = lines.findIndex((line) => line.id === fromId);
  const after = lines.slice(from + 1).find((line) => line.unsaved && line.id !== fromId);
  if (after) return after.id;
  const before = lines.slice(0, Math.max(from, 0)).find((line) => line.unsaved && line.id !== fromId);
  return before ? before.id : null;
}

/**
 * The price a line gets when the page picks its item itself, not the person
 * from the list: an exact name left in the box, Create invoice, the server's
 * late answer, or a new item saved from another line. A price already typed on
 * the line stays; an empty one takes the item's price (#1297).
 */
export function autoPickedPrice(linePrice: string, productPrice: number | string): string {
  return linePrice.trim() ? linePrice : String(productPrice);
}

/**
 * The price a line has after "Add … as a new item" saved the item and it was
 * placed on the line. On a sales bill, quotation or proforma it is the sheet's
 * selling price. On a purchase the typed price is the cost, so it stays; the
 * sheet's selling price only fills an empty one. A line that already held another item
 * (the name was typed over it) has that item's price, not a typed cost, so the
 * new item takes the sheet's price.
 */
export function priceAfterAdd(linePrice: string, productPrice: number | string, saleLike: boolean, lineHadItem = false): string {
  return saleLike ? String(productPrice) : autoPickedPrice(lineHadItem ? '' : linePrice, productPrice);
}

/**
 * The line after a product is put on it. Picked from the list (`byPage` false)
 * the line takes the item's price; picked by the page, a price already typed stays.
 */
export function linePickedWith<L extends { unit_price: string }>(line: L, product: { id: number; price: number | string }, byPage: boolean) {
  return {
    ...line,
    productId: String(product.id),
    unit_price: byPage ? autoPickedPrice(line.unit_price, product.price) : String(product.price),
    typedName: '',
    autoFilled: false,
  };
}

/**
 * The price the add-item sheet starts with when it is opened from a line. Only
 * on sales bills, quotations and proformas: on a purchase the line's price is
 * the cost, not the selling price. Never a price that came with an item picked
 * earlier on the line (the name was typed over it).
 */
export function sheetPriceFromLine(line: { productId: string; unit_price: string }, saleLike: boolean): string {
  return saleLike && !line.productId ? line.unit_price : '';
}

type TypedLine = { id: number; productId: string; typedName?: string; unit_price: string; autoFilled?: boolean };

/**
 * After an item is saved from one line, the other lines still holding a typed
 * name are matched again with it in the catalogue: an exact match is picked
 * (keeping the line's price), and what a left box says is brought up to date,
 * so no line still offers to add an item that now exists (#1297).
 */
export function recheckTypedLines<L extends TypedLine, P extends { id: number; name: string; sku: string; price: number | string }>(
  lines: readonly L[],
  checks: Readonly<Record<number, TypedItemCheck>>,
  catalogue: readonly P[],
): { lines: L[]; checks: Record<number, TypedItemCheck>; picked: number[] } {
  const nextChecks: Record<number, TypedItemCheck> = { ...checks };
  const picked: number[] = [];
  const nextLines = lines.map((line) => {
    const name = (line.typedName ?? '').trim();
    if (line.productId || !name) return line;
    const result = matchTypedItem(name, catalogue);
    if (result.kind === 'exact') {
      picked.push(line.id);
      delete nextChecks[line.id];
      return { ...line, productId: String(result.product.id), unit_price: autoPickedPrice(line.unit_price, result.product.price), typedName: '', autoFilled: false };
    }
    if (nextChecks[line.id] && result.kind === 'several') nextChecks[line.id] = { name, result: 'several', count: result.count };
    return line;
  });
  return { lines: nextLines, checks: nextChecks, picked };
}
