import { describe, expect, it } from 'vitest';
import { renderToString } from 'react-dom/server';
import LedgerCombobox from './LedgerCombobox';

const noop = () => undefined;

describe('LedgerCombobox with no ledgers', () => {
  it('is disabled by default, as the other pickers expect', () => {
    const html = renderToString(<LedgerCombobox id="x" ledgers={[]} value="" onChange={noop} required />);
    expect(html).toContain('disabled=""');
    expect(html).toContain('No ledgers available');
  });

  it('stays enabled when asked, so the required check can stop the form', () => {
    const html = renderToString(
      <LedgerCombobox id="x" ledgers={[]} value="" onChange={noop} required keepEnabledWhenEmpty emptyPlaceholder="Type your customer’s name" />,
    );
    expect(html).not.toContain('disabled=""');
    expect(html).toContain('placeholder="Type your customer’s name"');
    expect(html).toContain('data-focus-on-error="true"');
  });
});

describe('LedgerCombobox create option wiring', () => {
  it('renders closed and quiet until the user types, with or without onCreateNew', () => {
    const html = renderToString(<LedgerCombobox id="x" ledgers={[]} value="" onChange={noop} onCreateNew={noop} noun="customer" emptyHint="Type a name to add your first customer" keepEnabledWhenEmpty />);
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain('Add new customer');
    expect(html).not.toContain('Type a name to add your first customer');
  });
});
