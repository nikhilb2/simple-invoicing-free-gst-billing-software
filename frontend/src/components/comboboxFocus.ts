/**
 * True when focus moved to an element outside the combobox root (Tab or
 * Shift+Tab into another box). Focus that stays inside the root, or lands
 * nowhere (relatedTarget null: a click on empty page, the window losing focus),
 * is not a move: the outside-mousedown handler already covers the click.
 */
export function focusLeftCombobox(
  root: { contains(node: unknown): boolean } | null,
  relatedTarget: unknown,
): boolean {
  if (!root || !relatedTarget) return false;
  return !root.contains(relatedTarget);
}
