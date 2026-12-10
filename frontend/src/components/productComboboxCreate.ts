export type CreateOptionInput = {
  query: string;
  /**
   * Whether the box's text is the user's own: typed since the list opened, or
   * left in the box with nothing picked. False while the box still shows the
   * picked record's label, so that label never becomes the new record's name.
   */
  typed: boolean;
  /** True when the caller passed `onCreateNew`. */
  canCreate: boolean;
  /** What is being created, for the label. Defaults to "product". */
  noun?: string;
};

/**
 * The "+ Add new <noun>" row (#1272): present whenever the caller can create,
 * whatever the search found, so a near-namesake ("Atta 10kg" next to
 * "Atta 5kg") can still be added from the bill. `name` is the typed text, or
 * '' when nothing was typed. Null only when the caller did not opt in.
 */
export function createOption({ query, typed, canCreate, noun = 'product' }: CreateOptionInput): { name: string; label: string } | null {
  if (!canCreate) return null;
  const name = typed ? query.trim() : '';
  return { name, label: name ? `Add new ${noun} "${name}"` : `Add new ${noun}` };
}

/**
 * What the box shows once a product is picked: its name alone (#1285). The SKU
 * stays reachable: the dropdown rows name it, and the input's hover title
 * carries "Name (SKU)" on a desktop. Matching still takes both forms, so a
 * pasted "Name (SKU)" keeps selecting the item.
 */
export function productInputLabel(product: { name: string }): string {
  return product.name;
}

/**
 * The label the box should show after its selected product changes, or null to
 * leave the text alone. A cleared selection clears the stale name, but only on
 * the change itself: while nothing is selected, the text is what the user is
 * typing, and a product list refetch must not wipe it.
 */
export function labelForValueChange(
  previousValue: string,
  value: string,
  product: { name: string; sku: string } | undefined,
): string | null {
  if (product) return productInputLabel(product);
  if (previousValue && !value) return '';
  return null;
}

/** Rows the arrow keys can reach: every match, then the add row as the last stop. */
export function reachableRows(suggestionCount: number, hasCreate: boolean): number {
  return suggestionCount + (hasCreate ? 1 : 0);
}

/**
 * What Enter does. The add row's index is `suggestionCount`. With nothing
 * highlighted, Enter never creates while there are matches; with 0 matches it
 * creates only when the caller asks for that (the item box does, the customer
 * box doesn't).
 */
export function enterAction(
  activeIndex: number,
  suggestionCount: number,
  hasCreate: boolean,
  createWhenNothingHighlighted = false,
): 'select' | 'create' | 'none' {
  if (activeIndex >= 0 && activeIndex < suggestionCount) return 'select';
  if (hasCreate && activeIndex === suggestionCount) return 'create';
  if (hasCreate && activeIndex < 0 && suggestionCount === 0 && createWhenNothingHighlighted) return 'create';
  return 'none';
}

/**
 * Whether focusing the box opens the list filtered by its text (#1297): yes
 * when it holds typed text, no when it is empty or shows the picked product's
 * label (then the whole list opens, as before).
 */
export function filtersOnFocus(query: string, selectedLabel: string | null): boolean {
  if (query.trim() === '') return false;
  return query !== selectedLabel;
}
