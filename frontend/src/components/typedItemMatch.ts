/**
 * What a name typed into an item box (and not picked from the list) comes to
 * against the saved items (#1297). Pure, so the rules can be tested without a
 * DOM, and shared by the box (pick on blur) and the invoice page (the line's
 * hint and the check on Create invoice).
 *
 * - `exact`: one saved item's name or SKU is the typed text (trimmed, any
 *   case), or the text is the box's own label for it, `Name (SKU)`.
 * - `several`: two or more items match exactly, or none does exactly and the
 *   text is part of one or more (name or SKU), as the list filters them. A
 *   part of just one item ("Toor" for "Toor Dal 1kg") most likely means it, so
 *   it is not offered as a new name (Naina, #1298); count is then 1.
 * - `none`: nothing to pick, so the name isn't saved yet.
 */
export type MatchableProduct = { id: number; name: string; sku: string };

export type TypedItemMatch<P extends MatchableProduct = MatchableProduct> =
  | { kind: 'empty' }
  | { kind: 'exact'; product: P }
  | { kind: 'several'; count: number }
  | { kind: 'none' };

function unique<P extends MatchableProduct>(products: readonly P[]): P[] {
  return [...new Map(products.map((product) => [product.id, product])).values()];
}

/** The products the list shows for this text: name or SKU contains it, any case. */
export function productsContaining<P extends MatchableProduct>(text: string, products: readonly P[]): P[] {
  const typed = text.trim().toLowerCase();
  if (!typed) return [];
  return unique(products.filter((product) => `${product.name} ${product.sku}`.toLowerCase().includes(typed)));
}

export function matchTypedItem<P extends MatchableProduct>(text: string, products: readonly P[]): TypedItemMatch<P> {
  const typed = text.trim().toLowerCase();
  if (!typed) return { kind: 'empty' };
  const exact = unique(products.filter((product) => product.name.trim().toLowerCase() === typed
    || product.sku.trim().toLowerCase() === typed
    || `${product.name} (${product.sku})`.toLowerCase() === typed));
  if (exact.length === 1) return { kind: 'exact', product: exact[0] };
  if (exact.length > 1) return { kind: 'several', count: exact.length };
  const containing = productsContaining(typed, products);
  return containing.length >= 1 ? { kind: 'several', count: containing.length } : { kind: 'none' };
}

/** Names over 40 characters are cut to 40 and "…" in the line's text and button (the sheet gets the full name). */
export function shortItemName(name: string): string {
  const trimmed = name.trim();
  return trimmed.length > 40 ? `${trimmed.slice(0, 40)}…` : trimmed;
}
