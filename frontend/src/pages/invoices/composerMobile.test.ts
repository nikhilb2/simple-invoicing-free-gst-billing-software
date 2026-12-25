import { describe, expect, it } from 'vitest';
import { billingAsLine, isDefaultEntry, savedDocumentsLabel, savedDocumentsRoute, totalBarLabel } from './composerMobile';

describe('composerMobile', () => {
  it('sends invoices and quotations to their own saved lists', () => {
    expect(savedDocumentsRoute(false)).toBe('/invoices-view');
    expect(savedDocumentsRoute(true)).toBe('/quotations');
    expect(savedDocumentsLabel(false)).toBe('Saved invoices →');
    expect(savedDocumentsLabel(true)).toBe('Saved quotations →');
  });

  it('names the billing company with its GSTIN, or says the name is not set', () => {
    expect(billingAsLine(' Acme Traders ', ' 07ABCDE1234F1Z2 ')).toBe('Billing as Acme Traders · GSTIN 07ABCDE1234F1Z2');
    expect(billingAsLine('Acme Traders', '')).toBe('Billing as Acme Traders');
    expect(billingAsLine('Acme Traders', null)).toBe('Billing as Acme Traders');
    expect(billingAsLine('', '07ABCDE1234F1Z2')).toBe('Billing as: business name not set');
    expect(billingAsLine(undefined)).toBe('Billing as: business name not set');
    expect(billingAsLine(undefined, undefined, { loading: true })).toBe('Loading business details…');
    expect(billingAsLine(undefined, undefined, { failed: true })).toBe('');
    expect(billingAsLine('Acme Traders', '07ABCDE1234F1Z2', { loading: false, failed: false })).toBe('Billing as Acme Traders · GSTIN 07ABCDE1234F1Z2');
  });

  it('labels the sticky total', () => {
    expect(totalBarLabel('₹52.50')).toBe('Total ₹52.50');
  });

  it('hides the default header, and keeps it for editing and converting', () => {
    expect(isDefaultEntry({})).toBe(true);
    expect(isDefaultEntry({ editingInvoiceId: null, editingQuotation: null })).toBe(true);
    expect(isDefaultEntry({ editingInvoiceId: 12 })).toBe(false);
    expect(isDefaultEntry({ editingQuotation: { quotation_number: 'Q-1' } })).toBe(false);
    expect(isDefaultEntry({ conversion: {} })).toBe(false);
    expect(isDefaultEntry({ challanConversion: {} })).toBe(false);
  });

  it('has no link in the billing line', () => {
    const line = billingAsLine('Acme', '07ABCDE1234F1Z2');
    expect(line).not.toMatch(/<|href|http|Edit|Change/i);
  });
});
