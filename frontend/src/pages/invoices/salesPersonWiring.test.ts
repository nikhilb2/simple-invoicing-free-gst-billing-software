import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/* #1483. The tests run without a DOM, so how the composer wires the Sales person box
   is read from the source; the choices themselves are tested in salesPersons.test.ts. */
const page = readFileSync(fileURLToPath(new URL('./InvoicesPageView.tsx', import.meta.url)), 'utf8').replace(/\r\n/g, '\n');
const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');
const body = (name: string) => {
  const start = page.indexOf(`function ${name}(`);
  expect(start, name).toBeGreaterThan(0);
  return page.slice(start, page.indexOf('\n  }\n', start));
};

describe('the composer Sales person box', () => {
  it('shows only on sales bills while the setting is on', () => {
    expect(page).toContain("const salesPersonShown = salesPersonsOn && voucherType === 'sales';");
    expect(page).toContain('const salesPersonBlock = salesPersonShown ? (');
  });

  it('sits right after Invoice date in the same field grid, as the third column on desktop', () => {
    const date = page.indexOf('<label htmlFor="invoice-date">');
    const box = page.indexOf('<label htmlFor="invoice-sales-person">');
    expect(date).toBeGreaterThan(0);
    expect(box).toBeGreaterThan(date);
    expect(page.slice(date, box)).not.toContain('className="field-grid');
    expect(page).toContain("className={`field-grid${salesPersonShown ? ' composer-header--sales-person' : ''}`}");
    expect(page).toContain('Sales person <span className="field-label__optional">(optional)</span>');
  });

  /* Issue 1815: null follows the customer; what the box then shows is in salesPersons.test.ts. */
  it('starts a new bill, the form after a save and a conversion at the customer\'s person', () => {
    expect(page).toContain('const [salesPersonPick, setSalesPersonPick] = useState<string | null>(null);');
    for (const start of ['resetInvoiceForm', 'startConverting', 'startConvertingChallan']) {
      expect(body(start), start).toContain('setSalesPersonPick(null);');
    }
    expect(page).toMatch(/composerSalesPerson\(\{\s+picked: salesPersonPick,\s+customer: selectedLedger,\s+active: salesPersonsQuery\.data,/);
  });

  it('changes the choice only by hand or by loading a document, never when a customer is picked', () => {
    expect(page).toContain('onChange={(event) => setSalesPersonPick(event.target.value)}');
    expect(page.match(/setSalesPersonPick\(/g)).toHaveLength(6);
    expect(body('pickCustomer')).not.toContain('SalesPerson');
    // A kept draft that comes back says nothing of a sales person: the box follows its customer.
    expect(body('restoreKeptDraft')).not.toContain('SalesPerson');
  });

  it('says under the box where the person came from, and ties the line to the box', () => {
    const block = page.slice(page.indexOf('const salesPersonBlock'), page.indexOf('const validUntilBlock'));
    expect(block).toContain("aria-describedby={salesPerson.fromLastBill ? 'invoice-sales-person-hint' : undefined}");
    expect(block).toContain('{salesPerson.fromLastBill ? <small id="invoice-sales-person-hint" className="field-hint">{LAST_BILL_SALES_PERSON_HINT}</small> : null}');
  });

  it('shows the bill\'s own person on an edit, kept even when removed', () => {
    const edit = body('startEditingInvoice');
    expect(edit).toContain('setSalesPersonPick(invoice.sales_person_id ? String(invoice.sales_person_id) : \'\');');
    expect(edit).toContain('setKeptSalesPerson(invoice.sales_person_id && invoice.sales_person_name');
    expect(edit).not.toContain('setSalesPersonPick(null)');
  });

  it('copies a duplicated or repeated bill\'s person, and keeps no removed one', () => {
    const copy = body('startDuplicatingInvoice');
    expect(copy).toContain("setSalesPersonPick(invoice.voucher_type === 'sales' && invoice.sales_person_id ? String(invoice.sales_person_id) : '');");
    expect(copy).toContain('setKeptSalesPerson(null);');
  });

  it('sends the box only through salesPersonPayload', () => {
    expect(page).toContain('...salesPersonPayload(salesPersonsOn, voucherType, salesPerson),');
  });

  it('takes the customer\'s person from the saved bill before the form resets, and keeps nothing in the browser', () => {
    const submit = page.slice(page.indexOf('async function handleSubmitInvoice'));
    const taken = submit.indexOf('setLedgers((current) => withSavedSalesPerson(current, saved.ledger));');
    expect(taken).toBeGreaterThan(0);
    const reset = submit.indexOf('resetInvoiceForm();', taken);
    expect(reset).toBeGreaterThan(taken);
    expect(submit.slice(taken, reset)).not.toContain('catch');
    for (const file of ['./InvoicesPageView.tsx', '../settings/SalesPersonsPage.tsx', '../../utils/invoiceComposerPrefs.ts']) {
      expect(read(file), file).not.toMatch(/LastSalesPersonId|last_sales_person:|SalesPersonId\(salesPersonCompanyId/);
    }
  });

  it('is not sent by the ledger page\'s Create invoice window, so a bill made there changes nothing', () => {
    expect(read('../../components/CreateInvoiceModal.tsx')).not.toMatch(/sales_?person/i);
  });
});
