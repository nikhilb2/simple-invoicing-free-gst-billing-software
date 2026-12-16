/**
 * A save that worked is followed by a read of the list (#1778). If only that read fails, the
 * toast says "Saved, but the list could not be refreshed" (LOAD_SAVED_NOT_REFRESHED), not the
 * connection text. Query-driven pages (the Invoice Feed) cannot tell which request follows
 * which save, so a save leaves a mark, and the next list failure within a minute takes it.
 * The mark is cleared when a list loads, so an unrelated failure later is a plain one.
 */
const MARK_LIFETIME_MS = 60_000;

let markedAt: number | null = null;

export function markSaved(now = Date.now()): void {
  markedAt = now;
}

export function clearSavedMark(): void {
  markedAt = null;
}

/** True once for a failure that follows a save made at most a minute ago. */
export function takeSavedMark(now = Date.now()): boolean {
  const fresh = markedAt !== null && now - markedAt <= MARK_LIFETIME_MS;
  markedAt = null;
  return fresh;
}
