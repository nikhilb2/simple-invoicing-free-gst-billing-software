import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import CustomerNotice from './CustomerNotice';

const noop = () => {};

/* #1252: the box points at `invoice-ledger-error` while it has an error. */
describe('CustomerNotice', () => {
  it('keeps an empty, hidden target for aria-describedby while the server is asked', () => {
    const html = renderToStaticMarkup(
      <CustomerNotice boxId="invoice-ledger" problem={{ kind: 'customer-pending' }} noun="customer" missingMessage="Choose a customer" onAdd={noop} onFocusBox={noop} />,
    );
    expect(html).toBe('<small id="invoice-ledger-error" hidden=""></small>');
  });

  it('still shows the message for the other problems', () => {
    const html = renderToStaticMarkup(
      <CustomerNotice boxId="invoice-ledger" problem={{ kind: 'customer' }} noun="customer" missingMessage="Choose a customer" onAdd={noop} onFocusBox={noop} />,
    );
    expect(html).toContain('Choose a customer');
    expect(html).toContain('role="alert"');
  });
});
