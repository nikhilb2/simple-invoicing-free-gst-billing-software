/**
 * When the composer puts focus in the Customer box by itself (#1212).
 *
 * Only on a mouse-and-keyboard screen, on a new invoice nobody has started:
 * a text box focused on load opens the keyboard on a phone and covers half the form.
 */
export const FINE_POINTER_QUERY = '(hover: hover) and (pointer: fine)';

/** URL parameters that mean the page was opened for something other than a blank new invoice. */
const BLOCKING_PARAMS = ['add', 'focus', 'edit', 'duplicate', 'repeat', 'edit_quotation', 'from_quotation', 'from_challan', 'new'];

/** Read once at mount: `?add=` is removed from the URL once it is applied. */
export function urlBlocksCustomerAutofocus(params: Pick<URLSearchParams, 'has'>): boolean {
  return BLOCKING_PARAMS.some((key) => params.has(key));
}

export function hasFinePointer(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia?.(FINE_POINTER_QUERY).matches;
}

export type CustomerAutofocusFacts = {
  finePointer: boolean;
  /** The composer's data has arrived, so the box is usable. */
  loaded: boolean;
  /** Editing, converting a quotation or challan, or duplicating. */
  opensSavedDocument: boolean;
  customerChosen: boolean;
  urlBlocks: boolean;
  walkthroughRunning: boolean;
  /** The scan bar is on the page: it takes the caret on load, so the first scan is not lost. */
  scanFirst: boolean;
  /** Any sheet or dialog is open. */
  dialogOpen: boolean;
  /** Focus was already set (or deliberately skipped) once. */
  alreadyDone: boolean;
};

export function shouldAutofocusCustomer(facts: CustomerAutofocusFacts): boolean {
  return facts.finePointer
    && facts.loaded
    && !facts.opensSavedDocument
    && !facts.customerChosen
    && !facts.urlBlocks
    && !facts.walkthroughRunning
    && !facts.scanFirst
    && !facts.dialogOpen
    && !facts.alreadyDone;
}
