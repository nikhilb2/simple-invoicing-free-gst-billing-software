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
