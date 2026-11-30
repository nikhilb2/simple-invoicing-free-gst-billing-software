import { describe, expect, it } from 'vitest';
import { counterpartyFor } from './counterparty';

describe('counterpartyFor', () => {
  it('speaks of a customer on sales, quotations and receipts', () => {
    for (const type of ['sales', 'quotation', 'proforma', 'receipt']) {
      const c = counterpartyFor(type);
      expect(c.label).toBe('Customer');
      expect(c.noun).toBe('customer');
      expect(c.missingMessage).toBe('Choose a customer, or type a new name');
      expect(c.emptyPlaceholder).toBe('Type your customer\u2019s name');
      expect(c.firstHint).toBe('Type a name to add your first customer');
    }
  });

  it('speaks of a supplier on purchases and payments', () => {
    for (const type of ['purchase', 'payment']) {
      const c = counterpartyFor(type);
      expect(c.label).toBe('Supplier');
      expect(c.noun).toBe('supplier');
      expect(c.missingMessage).toBe('Choose a supplier, or type a new name');
      expect(c.emptyPlaceholder).toBe('Type your supplier\u2019s name');
      expect(c.firstHint).toBe('Type a name to add your first supplier');
    }
  });
});
