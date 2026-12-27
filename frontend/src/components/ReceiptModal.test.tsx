import { describe, expect, test, vi } from 'vitest';
import { renderToString } from 'react-dom/server';
import ReceiptModal from './ReceiptModal';
import PaymentModeAccount from './PaymentModeAccount';
import type { CompanyAccount } from '../types/api';

vi.mock('../context/FYContext', () => ({ useFY: () => ({ fyList: [], activeFY: null }) }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ isAdmin: false }) }));

function render(overrides: Partial<Parameters<typeof ReceiptModal>[0]> = {}) {
  return renderToString(
    <ReceiptModal
      ledgerId={4}
      ledgerName="Demo Traders"
      invoiceId={12}
      invoiceNumber="INV-2026-012"
      amountDue={613}
      onClose={() => {}}
      onSuccess={() => {}}
      onError={() => {}}
      {...overrides}
    />,
  );
}

function textOf(html: string): string {
  return html.replace(/<[^>]+>/g, '').replace(/&#x27;/g, "'").replace(/&amp;/g, '&');
}

describe('ReceiptModal opened for one bill (issue 1170)', () => {
  test('is the "Payment received" sheet for the preselected bill', () => {
    const html = render();
    expect(html).toContain('>Payment received</h2>');
    expect(textOf(html)).toContain('Demo Traders · INV-2026-012');
    expect(html).toContain('aria-label="Close payment received"');
  });

  test('fills in the full amount due and says nothing will be due', () => {
    const html = render();
    expect(html).toMatch(/<input[^>]*id="rcpt-amount"[^>]*value="613"/);
    expect(html).toMatch(/id="rcpt-amount"[^>]*inputMode="decimal"|inputMode="decimal"[^>]*id="rcpt-amount"/);
    expect(textOf(html)).toContain('Full amount due on this bill.');
    expect(textOf(html)).toContain('After this, nothing is due on this bill.');
  });

  test('has Cash chosen when no mode was used before', () => {
    const html = render();
    const chips = [...html.matchAll(/<button[^>]*class="scope-preset scope-preset--tap( scope-preset--on)?"[^>]*aria-pressed="(true|false)"[^>]*>([^<]+)<\/button>/g)];
    expect(chips.map((chip) => chip[3])).toEqual(['Cash', 'UPI', 'Bank transfer', 'Cheque']);
    expect(chips.filter((chip) => chip[2] === 'true').map((chip) => chip[3])).toEqual(['Cash']);
  });

  test('puts Save payment under the form, and the rest behind More details', () => {
    const html = render();
    const text = textOf(html);
    expect(html).toContain('novalidate=""');
    expect(text).toContain('Save payment');
    expect(text).toContain('Change date');
    expect(text).toContain('More details: account, reference, note, other bills');
    expect(text.indexOf('Save payment')).toBeLessThan(text.indexOf('More details'));
    // Not on the main sheet until More details is opened.
    expect(html).not.toContain('id="rcpt-account"');
    expect(html).not.toContain('id="rcpt-ref"');
    expect(text).not.toMatch(/Receipt|Allocate|Unallocated/);
  });
});

describe('ReceiptModal without a bill', () => {
  test('keeps the whole receipt form', () => {
    const html = render({ invoiceId: undefined, invoiceNumber: undefined, amountDue: undefined });
    expect(textOf(html)).toContain('Record Receipt — Demo Traders');
    expect(html).toContain('id="rcpt-account"');
    expect(textOf(html)).toContain('Save Receipt');
    expect(html).not.toContain('scope-preset--tap');
  });

  test('has no browser pop-ups, and stops the date at today in India (issue 1809)', () => {
    const html = render({ invoiceId: undefined, invoiceNumber: undefined, amountDue: undefined });
    expect(html).toMatch(/<form[^>]*novalidate=""/);
    expect(html).toMatch(/<input[^>]*id="rcpt-date"[^>]*max="\d{4}-\d{2}-\d{2}T23:59"/);
    expect(html).not.toMatch(/<input[^>]*id="rcpt-amount"[^>]*required/);
  });
});

describe('Save waits for the bill (issue 1170)', () => {
  test('is disabled while what is due on the bill is not known', () => {
    const html = render({ amountDue: undefined });
    expect(html).toMatch(/<button[^>]*type="submit"[^>]*disabled=""[^>]*>Save payment<\/button>/);
  });

  test('is enabled once the bill is known', () => {
    expect(render()).not.toMatch(/<button[^>]*type="submit"[^>]*disabled=""/);
  });
});

describe('which account a non-cash payment goes to (issue 1170)', () => {
  const account = (id: number, account_type: 'cash' | 'bank', display_name: string) =>
    ({ id, account_type, display_name }) as CompanyAccount;
  const cash = account(1, 'cash', 'Cash');
  const hdfc = account(2, 'bank', 'HDFC');
  const sbi = account(3, 'bank', 'SBI');
  const pick = (mode: string, accounts: CompanyAccount[], loaded = true) =>
    textAndHtml(renderToString(
      <PaymentModeAccount mode={mode} accounts={accounts} accountsLoaded={loaded} value={3} onChange={() => {}} />,
    ));
  const textAndHtml = (html: string) => ({ html, text: textOf(html) });

  test('UPI with 2 banks shows "Money went to" with only the banks, on the chosen one', () => {
    const { html, text } = pick('upi', [cash, hdfc, sbi]);
    expect(html).toContain('class="field"');
    expect(html).toContain('id="rcpt-account"');
    expect(html).toContain('class="input"');
    expect(text).toContain('Money went to');
    expect(text).toContain('HDFC (bank)');
    expect(text).toContain('SBI (bank)');
    expect(text).not.toMatch(/Cash|Unallocated/);
    expect(html).toMatch(/<option value="3" selected=""/);
  });

  test('Cash, or a single bank, shows nothing', () => {
    expect(pick('cash', [cash, hdfc, sbi]).html).toBe('');
    expect(pick('upi', [cash, hdfc]).html).toBe('');
  });

  test('with no bank account it says the payment goes to Cash, with no link', () => {
    const { html, text } = pick('bank', [cash]);
    expect(text).toBe('No bank account added yet, so this goes to Cash.');
    expect(html).toContain('class="field-hint"');
    expect(html).not.toContain('<a ');
    expect(pick('cash', [cash]).html).toBe('');
    expect(pick('bank', [], false).html).toBe('');
  });
});

describe('ReceiptModal full form: the allocation line', () => {
  test('hides the allocation line while the amount is empty or not more than 0', () => {
    const text = textOf(render({ invoiceId: undefined, invoiceNumber: undefined, amountDue: undefined }));
    expect(text).toContain('Allocate against invoices');
    expect(text).not.toMatch(/Allocated ₹|Over-allocated/);
  });
});
