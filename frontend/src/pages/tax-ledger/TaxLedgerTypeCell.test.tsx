import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import TaxLedgerTypeCell from './TaxLedgerTypeCell';

const base = { source_voucher_type: 'sales' as const, entry_type: 'credit_note' as const, gst_excluded: false };

describe('TaxLedgerTypeCell', () => {
  it('tags a late credit note GST not counted and stacks its tags', () => {
    const html = renderToStaticMarkup(<TaxLedgerTypeCell entry={{ ...base, gst_excluded: true }} />);
    expect(html).toContain('tax-ledger-type-cell--stacked');
    expect(html).toContain('>Credit Note</span>');
    expect(html.indexOf('Credit Note')).toBeLessThan(html.indexOf('GST not counted'));
    expect(html).toContain('tax-ledger-note-tag--excluded');
  });

  it('leaves a normal credit note as it was', () => {
    const html = renderToStaticMarkup(<TaxLedgerTypeCell entry={base} />);
    expect(html).toContain('Credit Note');
    expect(html).not.toContain('GST not counted');
    expect(html).not.toContain('stacked');
  });

  it('leaves an invoice with only its badge', () => {
    const html = renderToStaticMarkup(<TaxLedgerTypeCell entry={{ ...base, entry_type: 'invoice' }} />);
    expect(html).not.toContain('tax-ledger-note-tag');
    expect(html).not.toContain('stacked');
  });
});
