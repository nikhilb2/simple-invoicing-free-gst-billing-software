/**
 * The Parts editor shows one message at a time: an error or a success, never
 * both. Every attempt clears the old message first, then sets its own, so a
 * stale "Part added." cannot sit beside a duplicate-part error.
 */
export type BomMessage = { kind: 'error' | 'success'; text: string } | null;

/** A success line clears itself after about four seconds. */
export const BOM_SUCCESS_MESSAGE_MS = 4000;

export function clearBomMessage(): BomMessage {
  return null;
}

export function bomError(text: string): BomMessage {
  return { kind: 'error', text };
}

export function bomSuccess(text: string): BomMessage {
  return { kind: 'success', text };
}

/**
 * Schedule the auto-clear for a success message. Returns the timer so the
 * caller can cancel it when a new message replaces this one or the editor
 * closes. Errors stay until the next attempt or edit, so they get no timer.
 */
export function scheduleBomSuccessClear(
  message: BomMessage,
  clear: () => void,
): ReturnType<typeof setTimeout> | null {
  if (message?.kind !== 'success') return null;
  return setTimeout(clear, BOM_SUCCESS_MESSAGE_MS);
}
