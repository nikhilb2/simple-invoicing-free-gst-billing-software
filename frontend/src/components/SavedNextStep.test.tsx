import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, test } from 'vitest';
import SavedNextStep from './SavedNextStep';
import { INVOICE_PATH } from '../features/firstInvoiceTour/tourSteps';

function render(props: { saved: boolean; hasInvoice: boolean | undefined; canCreate: boolean }) {
  return renderToStaticMarkup(
    <MemoryRouter>
      <SavedNextStep {...props} />
    </MemoryRouter>,
  );
}

describe('Saved next step on Settings → Company (issue 1648)', () => {
  test('shows the text and the button to the composer when saved and no invoice yet', () => {
    const html = render({ saved: true, hasInvoice: false, canCreate: true });
    expect(html).toContain('role="status"');
    expect(html).toContain('<strong>Saved.</strong> Next: create your first invoice.');
    expect(html).toContain('Create your first invoice');
    expect(html).toContain(`href="${INVOICE_PATH}"`);
    expect(INVOICE_PATH).toBe('/invoices');
    expect(html).toContain('button button--primary');
  });

  test('is hidden once the company has an invoice', () => {
    expect(render({ saved: true, hasInvoice: true, canCreate: true })).toBe('');
  });

  test('is hidden while the invoice lookup is loading or failed (undefined)', () => {
    expect(render({ saved: true, hasInvoice: undefined, canCreate: true })).toBe('');
  });

  test('is hidden before a save', () => {
    expect(render({ saved: false, hasInvoice: false, canCreate: true })).toBe('');
  });

  test('is hidden for a role that cannot start the first invoice', () => {
    expect(render({ saved: true, hasInvoice: false, canCreate: false })).toBe('');
  });
});
