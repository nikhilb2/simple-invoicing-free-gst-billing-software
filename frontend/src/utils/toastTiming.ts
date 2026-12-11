export const SUCCESS_TOAST_MS = 5000;
/** Errors stay longer than successes so they can be read, but they do clear (issue 956). */
export const ERROR_TOAST_MS = 8000;

/**
 * Calls `clear` once after `durationMs`; returns a cleanup that cancels it.
 * `null` means no timer: the toast stays until closed. (`setTimeout(fn, Infinity)`
 * would fire at once, so it is not used for that.)
 */
export function scheduleToastDismiss(durationMs: number | null, clear: () => void): () => void {
  if (durationMs === null) {
    return () => undefined;
  }
  const timeoutId = setTimeout(clear, durationMs);
  return () => clearTimeout(timeoutId);
}
