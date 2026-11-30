import { describe, expect, it } from 'vitest';
import { shouldAutofocusCustomer, urlBlocksCustomerAutofocus, type CustomerAutofocusFacts } from './customerAutofocus';

const ok: CustomerAutofocusFacts = {
  finePointer: true,
  loaded: true,
  opensSavedDocument: false,
  customerChosen: false,
  urlBlocks: false,
  walkthroughRunning: false,
  scanFirst: false,
  dialogOpen: false,
  alreadyDone: false,
};

describe('shouldAutofocusCustomer', () => {
  it('focuses Customer on a new invoice with a mouse', () => {
    expect(shouldAutofocusCustomer(ok)).toBe(true);
  });
  it('never focuses on a touch screen', () => {
    expect(shouldAutofocusCustomer({ ...ok, finePointer: false })).toBe(false);
  });
  it.each([
    ['not loaded', { loaded: false }],
    ['editing, converting or duplicating', { opensSavedDocument: true }],
    ['a customer already chosen', { customerChosen: true }],
    ['the URL asks for something else', { urlBlocks: true }],
    ['the walkthrough is running', { walkthroughRunning: true }],
    ['the scan bar is on the page (serial-tracked products)', { scanFirst: true }],
    ['a sheet or dialog is open', { dialogOpen: true }],
    ['focus was already set once', { alreadyDone: true }],
  ] as const)('does not focus: %s', (_name, change) => {
    expect(shouldAutofocusCustomer({ ...ok, ...change })).toBe(false);
  });
});

describe('urlBlocksCustomerAutofocus', () => {
  it.each(['add=customer', 'add=product', 'focus=gstin', 'edit=4', 'duplicate=4', 'repeat=4', 'edit_quotation=2', 'from_quotation=2', 'from_challan=3', 'new=quotation'])('blocks on ?%s', (query) => {
    expect(urlBlocksCustomerAutofocus(new URLSearchParams(query))).toBe(true);
  });
  it('allows a plain /invoices', () => {
    expect(urlBlocksCustomerAutofocus(new URLSearchParams(''))).toBe(false);
    expect(urlBlocksCustomerAutofocus(new URLSearchParams('utm_source=x'))).toBe(false);
  });
});
