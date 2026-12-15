import { LOAD_FAILED_WHAT, loadFailedMessage } from './loadFailure';

/** What each Sales list says when it is empty but the company does have bills. */
export const FEED_EMPTY_NO_INVOICES = 'No invoices registered yet. Create your first invoice to get started.';
/** The invoice list request got no answer: never read as an empty account (#1760). */
export const FEED_LOAD_FAILED = loadFailedMessage(LOAD_FAILED_WHAT.feed);
export const CHALLANS_EMPTY_NO_CHALLANS =
  'No delivery challans yet. A challan records goods sent to a customer before the bill; it takes them out of stock until you invoice or cancel it.';
export const QUOTATIONS_EMPTY_NO_QUOTATIONS =
  'No quotations yet. A quotation or proforma invoice is an offer: it moves no stock and reaches no report until you convert it to an invoice.';
export const DUES_EMPTY_FILTERED = 'No invoices match your due filters. Try adjusting the due window or search.';
export const LIST_EMPTY_FILTERED = 'Nothing matches these filters. Try a different status or search.';

/** The Ledgers page with no ledger and no search: plain words, not "ledger" (#1777). */
export const LEDGERS_EMPTY = {
  title: 'No customers or suppliers yet',
  line: 'Add the people you sell to and buy from. You need one customer for your first bill.',
  button: 'Add your first customer',
} as const;
