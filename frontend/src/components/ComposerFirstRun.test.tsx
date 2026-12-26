import { renderToStaticMarkup, renderToString } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import {
  BILL_TYPE_HINT,
  BillTypeRow,
  COMPOSER_SUBMIT_HINT,
  COMPOSER_SUBMIT_HINT_ID,
  ComposerInvoiceCount,
  ComposerSubmitHint,
  FIRST_ITEM_HINT,
  FIRST_CUSTOMER_TEXT,
  FirstCustomerHint,
  FirstItemButton,
  QuotationsFirstRunNote,
  VoucherTypeSelect,
} from './ComposerFirstRun';
import { voucherTypeOptions } from '../utils/getStarted';

const noop = () => undefined;

describe('BillTypeRow', () => {
  it('shows Bill type, Sales invoice and a Change button, and no dropdown', () => {
    const html = renderToString(<BillTypeRow onChange={noop} />);
    expect(html).toContain('Bill type');
    expect(html).toContain('Sales invoice');
    expect(html).toContain('>Change</button>');
    expect(html).toContain('link-button link-button--tap');
    expect(html).not.toContain('<select');
    expect(html.indexOf('Bill type')).toBeLessThan(html.indexOf('Sales invoice'));
  });

  it('shows Bill of Supply when composing a composition-scheme Bill of Supply', () => {
    const html = renderToString(<BillTypeRow billOfSupply onChange={noop} />);
    expect(html).toContain('Bill type');
    expect(html).toContain('Bill of Supply');
    expect(html).not.toContain('Sales invoice');
    expect(html).toContain('>Change</button>');
  });
});

describe('VoucherTypeSelect', () => {
  it.each(['quotation', 'proforma'])('selects %s initially and after switching, with only document options', (value) => {
    const html = renderToString(
      <VoucherTypeSelect openedAsQuote afterChange={false} value={value} disabled={false} onChange={noop}>
        {voucherTypeOptions({ openedAsQuote: true, firstRunChange: false }).map((option) => (
          <option key={option.value} value={option.value}>{option.label}</option>
        ))}
      </VoucherTypeSelect>,
    );
    expect(html).toContain('>Document type</label>');
    expect(html).toContain(`<option value="${value}" selected="">`);
    expect(html.match(/<option /g)).toHaveLength(2);
    expect(html).not.toContain('Payment');
    expect(html).not.toContain('Receipt');
    expect(html).not.toContain('class="field-hint"');
  });

  it('keeps the document selector disabled on a saved quotation', () => {
    const html = renderToString(
      <VoucherTypeSelect openedAsQuote afterChange={false} value="quotation" disabled onChange={noop}>
        {voucherTypeOptions({ openedAsQuote: true, firstRunChange: false, allowOffers: false }).map((option) => (
          <option key={option.value} value={option.value}>{option.label}</option>
        ))}
      </VoucherTypeSelect>,
    );
    expect(html).toContain('disabled=""');
    expect(html).toContain('>Document type</label>');
    expect(html.match(/<option /g)).toHaveLength(2);
  });
  const render = (afterChange: boolean) => renderToString(
    <VoucherTypeSelect afterChange={afterChange} value="sales" disabled={false} onChange={noop}>
      <option value="sales">Sales</option>
    </VoucherTypeSelect>,
  );

  it('after Change, is the dropdown with the hint under it', () => {
    const html = render(true);
    expect(html).toContain('id="invoice-voucher-type"');
    expect(html).toContain(BILL_TYPE_HINT);
    expect(html).toContain('>Bill type</label>');
    expect(html).not.toContain('Voucher type');
    expect(BILL_TYPE_HINT).toBe('Purchase: a bill you got from a supplier. Quotation and proforma: offers, not bills.');
    expect(html).toContain('aria-describedby="invoice-voucher-type-hint"');
    expect(html.indexOf('<select')).toBeLessThan(html.indexOf('field-hint'));
  });

  it('is today\'s dropdown, labelled Bill type, without the hint, otherwise', () => {
    const html = render(false);
    expect(html).toContain('>Bill type</label>');
    expect(html).not.toContain('Voucher type');
    expect(html).not.toContain('class="field-hint"');
  });
});

describe('ComposerInvoiceCount', () => {
  it.each(['quotation', 'proforma'] as const)('renders nothing for %s', (voucherType) => {
    expect(renderToString(<ComposerInvoiceCount voucherType={voucherType} total={6} />)).toBe('');
  });

  it.each(['sales', 'purchase', 'payment', 'receipt'] as const)('preserves the invoice count and phone hiding for %s', (voucherType) => {
    expect(renderToStaticMarkup(<ComposerInvoiceCount voucherType={voucherType} total={6} />)).toBe(
      '<div class="status-chip composer-hide-phone">6 invoices listed</div>',
    );
  });
});

describe('FirstItemButton', () => {
  it('is a full-width ghost button with the tour target and the hint', () => {
    const html = renderToString(<FirstItemButton id="invoice-product-1" onClick={noop} />);
    expect(html).toContain('class="button button--ghost first-item-button"');
    expect(html).toContain('data-tour="add-product"');
    expect(html).toContain('id="invoice-product-1"');
    expect(html).toContain('Add your first item');
    expect(html).toContain(FIRST_ITEM_HINT);
    expect(FIRST_ITEM_HINT).toBe('Name, price and GST %. It goes on this bill and is saved for next time.');
  });

  it('is the filled teal button, with the hint straight after it, when it is the next step', () => {
    const html = renderToString(<FirstItemButton id="invoice-product-1" primary onClick={noop} />);
    expect(html).toContain('class="button button--primary first-item-button first-item-button--primary"');
    expect(html).not.toContain('button--ghost');
    expect(html).toContain('data-tour="add-product"');
    expect(html.indexOf('</button>')).toBeLessThan(html.indexOf(FIRST_ITEM_HINT));
  });
});

describe('FirstCustomerHint', () => {
  it('is a plain hint under the Customer box, with no button and no box', () => {
    const html = renderToString(<FirstCustomerHint />);
    expect(html).toContain('class="field-hint"');
    expect(html).toContain('Only the name is needed. Phone, address and GSTIN can come later.');
    expect(FIRST_CUSTOMER_TEXT).toBe('Only the name is needed. Phone, address and GSTIN can come later.');
    expect(html).not.toContain('<button');
    expect(html).not.toContain('Add your first customer');
    expect(html).not.toContain('add-customer');
  });
});

describe('QuotationsFirstRunNote', () => {
  it('says a quotation is an offer and links to a new invoice', () => {
    const html = renderToString(<MemoryRouter><QuotationsFirstRunNote /></MemoryRouter>);
    expect(html).toContain('marketplace-note marketplace-note--emphasis');
    expect(html).toContain('A quotation is an offer, not a bill.');
    expect(html).toContain('It doesn&#x27;t count in your sales or GST. To bill a customer now, make an invoice.');
    expect(html).toContain('href="/invoices"');
    expect(html).toContain('button button--ghost button--small');
    expect(html).toContain('New invoice');
  });
});

describe('ComposerSubmitHint', () => {
  const render = (props: Partial<Parameters<typeof ComposerSubmitHint>[0]> = {}) => renderToStaticMarkup(
    <ComposerSubmitHint isNewSalesInvoice hasInvoice={false} submitReason="" hasProduct {...props} />,
  );

  it('shows beside Create invoice on a new sales invoice in a company with no invoice yet', () => {
    expect(render()).toBe(
      '<p class="field-hint composer-submit__hint" id="composer-submit-hint">You can still edit or cancel this bill after you create it.</p>',
    );
    expect(COMPOSER_SUBMIT_HINT).toBe('You can still edit or cancel this bill after you create it.');
    expect(COMPOSER_SUBMIT_HINT_ID).toBe('composer-submit-hint');
  });

  it('hides while a reason it cannot be created yet is showing, so the bar grows by one line only', () => {
    expect(render({ submitReason: 'Choose a customer.' })).toBe('');
  });

  it('hides until the company has an item: the line at the top says it before that', () => {
    expect(render({ hasProduct: false })).toBe('');
  });

  it('hides once the company has an invoice, and before that is known', () => {
    expect(render({ hasInvoice: true })).toBe('');
    expect(render({ hasInvoice: undefined })).toBe('');
    expect(render({ hasInvoice: null })).toBe('');
  });

  it('hides when it is not a new sales invoice, such as an edit, a quotation, a purchase, a payment or a receipt', () => {
    expect(render({ isNewSalesInvoice: false })).toBe('');
  });
});

describe('VoucherTypeSelect: the kept-form line under Bill type (issue 1810)', () => {
  const render = (props: { keptLine?: { kind: 'sales' | 'purchase' | 'quotation' | 'proforma'; label: string } | null; afterChange?: boolean; value?: string }) => renderToStaticMarkup(
    <VoucherTypeSelect afterChange={props.afterChange ?? false} keptLine={props.keptLine} value={props.value ?? 'quotation'} disabled={false} onChange={noop}>
      <option value="quotation">Quotation</option>
    </VoucherTypeSelect>,
  );

  it.each([
    ['sales', 'Sales', 'Your unfinished bill is kept. Change this back to <strong>Sales</strong> to see it.'],
    ['sales', 'Sales invoice', 'Your unfinished bill is kept. Change this back to <strong>Sales invoice</strong> to see it.'],
    ['purchase', 'Purchase', 'Your unfinished bill is kept. Change this back to <strong>Purchase</strong> to see it.'],
    ['quotation', 'Quotation', 'Your unfinished quotation is kept. Change this back to <strong>Quotation</strong> to see it.'],
    ['proforma', 'Proforma invoice', 'Your unfinished proforma is kept. Change this back to <strong>Proforma invoice</strong> to see it.'],
  ] as const)('says the %s form (%s) is kept, with the option name in bold', (kind, label, text) => {
    const html = render({ keptLine: { kind, label } });
    expect(html).toContain(text);
    expect(html).toContain('class="field-hint field-hint--live"');
    expect(html.indexOf('<select')).toBeLessThan(html.indexOf(text));
  });

  it('is a status element that is already on the page when it is empty, so it is announced when it fills', () => {
    const empty = render({});
    expect(empty).toContain('id="invoice-voucher-type-kept" role="status" aria-live="polite"></p>');
    expect(empty).not.toContain('aria-describedby');
    const filled = render({ keptLine: { kind: 'sales', label: 'Sales' } });
    expect(filled).toContain('id="invoice-voucher-type-kept" role="status" aria-live="polite">Your unfinished bill');
    expect(filled).toContain('aria-describedby="invoice-voucher-type-kept"');
  });

  it('takes the place of the Purchase / Quotation hint while it shows', () => {
    const html = render({ keptLine: { kind: 'sales', label: 'Sales' }, afterChange: true });
    expect(html).not.toContain(BILL_TYPE_HINT);
    expect(html).not.toContain('id="invoice-voucher-type-hint"');
    expect(render({ afterChange: true })).toContain(BILL_TYPE_HINT);
  });
});
