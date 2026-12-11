/**
 * Pure logic for the "which serials are still in your shop?" picker (#972).
 *
 * Tracking was switched off, units were sold, and tracking is now being switched
 * back on: the product has more in-stock serials (T) than units on the shelf
 * (N). The owner ticks the N they still have; the other W = T - N are written
 * off by the server (`SerialManager.keep_only`). Kept free of React so the rules
 * run in Node tests with no DOM.
 */

export const KEEP_SAVE_FAILED = "Couldn't save. Check your internet and try again.";
export const SEARCH_MIN_TOTAL = 9; // the search box and Tick all show only when T > 8
export const CONFIRM_LIST_LIMIT = 4;

export function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}

/** The picker replaces today's entry sheet only when the shelf holds fewer units than we have serials. */
export function needsKeepPicker(onHand: number, inStockSerials: number): boolean {
  return inStockSerials > onHand;
}

export function writeOffCount(total: number, keep: number): number {
  return Math.max(total - keep, 0);
}

export function showSearch(total: number): boolean {
  return total >= SEARCH_MIN_TOTAL;
}

export function keepTitle(keep: number): string {
  return `Which ${keep} are still in your shop?`;
}

export type KeepIntro = { product: string; units: string; serials: string; keep: number; writeOff: number };

/** Pieces of the intro sentence, so the component can bold the two counts. */
export function keepIntro(productName: string, keep: number, total: number): KeepIntro {
  return {
    product: productName,
    units: plural(keep, 'unit'),
    serials: plural(total, 'serial number'),
    keep,
    writeOff: writeOffCount(total, keep),
  };
}

export function keepIntroText(productName: string, keep: number, total: number): string {
  const intro = keepIntro(productName, keep, total);
  return (
    `${intro.product} has ${intro.units} on the shelf, but we have ${intro.serials} in stock. `
    + `Some units were sold while tracking was off. Tick the ${keep} you still have. `
    + `The other ${intro.writeOff} will be written off.`
  );
}

export type CounterState = 'short' | 'complete' | 'over';

export function counterState(picked: number, keep: number): CounterState {
  if (picked === keep) return 'complete';
  return picked > keep ? 'over' : 'short';
}

/** The hint under the counter. `alert` hints are announced at once (too many ticked). */
export function keepHint(picked: number, keep: number): { text: string; alert: boolean } | null {
  if (picked > keep) {
    const extra = picked - keep;
    return { text: `${extra} too many. Untick ${extra}.`, alert: true };
  }
  if (picked === keep) return null;
  if (picked === 0) return { text: `Tick the ${keep} you still have.`, alert: false };
  return { text: `Tick ${keep - picked} more.`, alert: false };
}

export function canSaveKeep(picked: number, keep: number, busy: { loading: boolean; saving: boolean }): boolean {
  return picked === keep && keep >= 0 && !busy.loading && !busy.saving;
}

/** The line above the buttons: only once the pick is exactly right. */
export function writeOffLine(picked: number, keep: number, total: number): string | null {
  if (picked !== keep) return null;
  return `${plural(writeOffCount(total, keep), 'serial')} will be written off.`;
}

export function showingText(shown: number, total: number): string {
  return `Showing ${shown} of ${total}`;
}

export function noMatchText(query: string): string {
  return `No serial number has "${query}". Ticked ones stay ticked.`;
}

export function filterSerials(codes: string[], query: string): string[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return codes;
  return codes.filter((code) => code.toLowerCase().includes(needle));
}

/**
 * What Enter does in the search box: a scanner types the code and sends Enter,
 * so exactly one match is ticked (and the box cleared by the caller). Any other
 * count does nothing.
 */
export function scannerPick(codes: string[], query: string): string | null {
  if (!query.trim()) return null;
  const matches = filterSerials(codes, query);
  return matches.length === 1 ? matches[0] : null;
}

export function unticked(codes: string[], ticked: ReadonlySet<string>): string[] {
  return codes.filter((code) => !ticked.has(code));
}

/** Ticks that still point at a serial in the list after a reload (someone may have sold one). */
export function dropStaleTicks(ticked: ReadonlySet<string>, available: string[]): Set<string> {
  const live = new Set(available);
  return new Set([...ticked].filter((code) => live.has(code)));
}

export function confirmTitle(writeOff: number): string {
  return `Write off ${plural(writeOff, 'serial')}?`;
}

export function confirmIntro(): string {
  return "These serial numbers belong to units that already left your shop. We'll mark them written off:";
}

/** The first four codes, then "and k more". */
export function confirmCodes(codes: string[]): { shown: string[]; more: string | null } {
  const shown = codes.slice(0, CONFIRM_LIST_LIMIT);
  const rest = codes.length - shown.length;
  return { shown, more: rest > 0 ? `and ${rest} more` : null };
}

export function confirmOutro(keep: number): string {
  return `Your stock stays at ${keep}. You can't undo this from the app.`;
}

export function confirmButton(writeOff: number): string {
  return `Write off ${writeOff} and turn on tracking`;
}

export function keepSuccessToast(keep: number, writeOff: number): string {
  return `Serial tracking is on. ${keep} kept, ${writeOff} written off.`;
}

/**
 * The server's "provide N serial number(s)" count, in either wording it uses:
 * "provide 2 serial numbers to enable serial tracking" (units still owed) and
 * "Provide the 3 serial numbers of the units still on the shelf" (the pick).
 * Case-insensitive, because the second one starts a sentence.
 */
export function parseOwedCount(message: string): number | null {
  const match = message.match(/provide (?:the )?(\d+) serial number/i);
  return match ? Number(match[1]) : null;
}

/** True when the server is asking for the pick, which means the sheet in use is the wrong kind. */
export function asksForPick(message: string): boolean {
  return /serial numbers? of the units still on the shelf/i.test(message);
}

/** True when every shown row is ticked, so the link offers to untick them. */
export function allShownTicked(shown: string[], ticked: ReadonlySet<string>): boolean {
  return shown.length > 0 && shown.every((code) => ticked.has(code));
}

/**
 * Tick all / Untick all: acts on the rows shown only. Rows not shown keep their
 * ticks, so with no search it is the whole list.
 */
export function toggleShown(ticked: ReadonlySet<string>, shown: string[]): Set<string> {
  const next = new Set(ticked);
  if (shown.length === 0) return next;
  if (allShownTicked(shown, ticked)) {
    for (const code of shown) next.delete(code);
  } else {
    for (const code of shown) next.add(code);
  }
  return next;
}

/** "Tick all" with no search; "Tick these 10" with one, counting the rows shown. */
export function tickAllLabel(shown: string[], ticked: ReadonlySet<string>, query: string): string {
  const verb = allShownTicked(shown, ticked) ? 'Untick' : 'Tick';
  return query.trim() === '' ? `${verb} all` : `${verb} these ${shown.length}`;
}
