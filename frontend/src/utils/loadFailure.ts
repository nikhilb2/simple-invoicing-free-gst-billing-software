/**
 * What a page says when its data could not be loaded (#1778). One place for the words,
 * so Dashboard, Ledgers, Dues, the notes and the reports read alike. A failed load is
 * never shown as "nothing yet" or as zeros: the page says so, with Try again.
 */

/** The `<what>` of "<what> could not be loaded.", per page. */
export const LOAD_FAILED_WHAT = {
  dashboard: 'Your dashboard',
  ledgers: 'Your customers and suppliers',
  dues: 'Your dues',
  creditNotes: 'Your credit notes',
  feed: 'Your bills',
  dayBook: 'Your day book',
  cashBank: 'Your cash and bank entries',
  taxLedger: 'Your tax ledger',
  tds: 'Your TDS report',
  analytics: 'Your sales report',
} as const;

export type LoadFailedPage = keyof typeof LOAD_FAILED_WHAT;

/** Said when the request got no answer at all. */
export const LOAD_FAILED_NO_ANSWER = 'Check your internet and try again.';

/**
 * The toast when a save worked and only the list read afterwards failed. "Couldn't connect"
 * beside the success toast would read as a failed save (16 December).
 */
export const LOAD_SAVED_NOT_REFRESHED = 'Saved, but the list could not be refreshed. Reload the page to see the change.';

/** The one button under the message. */
export const LOAD_FAILED_RETRY = 'Try again';

/**
 * "Your dues could not be loaded. Check your internet and try again." When the server
 * did answer with its own text (no permission, say), `reason` replaces the second sentence.
 */
export function loadFailedMessage(what: string, reason?: string | null): string {
  const text = reason?.trim();
  if (!text) return `${what} could not be loaded. ${LOAD_FAILED_NO_ANSWER}`;
  return `${what} could not be loaded. ${/[.!?]$/.test(text) ? text : `${text}.`}`;
}
