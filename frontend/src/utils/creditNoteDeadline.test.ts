import { describe, expect, it } from 'vitest';
import { gstDeadline, invoicesBeingCredited, isPastGstDeadline, lateNoteWarning, LATE_NOTE_HEADLINE } from './creditNoteDeadline';

const old1 = { id: 1, invoice_number: 'INV-2025-001', invoice_date: '2025-08-10' };
const old2 = { id: 2, invoice_number: 'INV-2025-002', invoice_date: '2025-09-01' };
const newer = { id: 3, invoice_number: 'INV-2026-001', invoice_date: '2026-12-10' };
const newer2 = { id: 4, invoice_number: 'INV-2026-002', invoice_date: '2026-12-11' };

describe('gstDeadline', () => {
  it('is 30 November after the financial year the sale falls in', () => {
    expect(gstDeadline('2026-03-31')).toBe('2026-11-30');
    expect(gstDeadline('2026-04-01')).toBe('2027-11-30');
    expect(gstDeadline('2025-08-10')).toBe('2026-11-30');
    expect(gstDeadline('2026-01-15T10:00:00')).toBe('2026-11-30');
  });

  it('has none without a usable date', () => {
    expect(gstDeadline(null)).toBeNull();
    expect(gstDeadline('')).toBeNull();
    expect(gstDeadline('not a date')).toBeNull();
    expect(gstDeadline('9999-04-01')).toBeNull();
  });
});

describe('isPastGstDeadline', () => {
  it('counts the deadline day itself as on time', () => {
    expect(isPastGstDeadline('2026-11-30', '2025-08-10')).toBe(false);
    expect(isPastGstDeadline('2026-12-01', '2025-08-10')).toBe(true);
  });

  it('keeps 31 March and 1 April sales apart', () => {
    expect(isPastGstDeadline('2026-12-01', '2026-03-31')).toBe(true);
    expect(isPastGstDeadline('2026-12-01', '2026-04-01')).toBe(false);
  });

  it('is false for an empty note date', () => {
    expect(isPastGstDeadline('', '2025-08-10')).toBe(false);
  });
});

describe('lateNoteWarning', () => {
  const name = 'Ravi Stores';

  it('says nothing when no invoice is ticked or none is late', () => {
    expect(lateNoteWarning('2026-12-16', [], name)).toBeNull();
    expect(lateNoteWarning('2026-12-16', [newer], name)).toBeNull();
  });

  it('says nothing for a supplier\'s note', () => {
    expect(lateNoteWarning('2026-12-16', [old1], name, 'inward')).toBeNull();
    expect(lateNoteWarning('2026-12-16', [old1], name, 'outward')).not.toBeNull();
  });

  it('goes away when the late invoice is unticked or the date moves to the deadline', () => {
    expect(lateNoteWarning('2026-12-16', [old1], name)).not.toBeNull();
    expect(lateNoteWarning('2026-12-16', [], name)).toBeNull();
    expect(lateNoteWarning('2026-11-30', [old1], name)).toBeNull();
    expect(lateNoteWarning('2026-12-01', [old1], name)).not.toBeNull();
  });

  it('names the one late invoice and its deadline', () => {
    expect(lateNoteWarning('2026-12-16', [old1], name)).toEqual({
      headline: LATE_NOTE_HEADLINE,
      body: 'INV-2025-001 is past its GST deadline, 30-11-2026. The note still lowers what Ravi Stores owes you.',
    });
    expect(LATE_NOTE_HEADLINE).toBe('This credit note won’t reduce your GST.');
  });

  it('falls back to #id for an invoice without a number', () => {
    const warning = lateNoteWarning('2026-12-16', [{ id: 7, invoice_number: '', invoice_date: '2025-08-10' }], name);
    expect(warning?.body).toMatch(/^#7 is past/);
  });

  it('does not name them when several are all late', () => {
    expect(lateNoteWarning('2026-12-16', [old1, old2], name)?.body).toBe(
      'These invoices are past their GST deadline. The note still lowers what Ravi Stores owes you.',
    );
  });

  it('asks for a separate note when one late invoice has one other', () => {
    expect(lateNoteWarning('2026-12-16', [old1, newer], name)?.body).toBe(
      'INV-2025-001 is past its GST deadline, 30-11-2026. Make a separate note for the other invoice, so that one still does.',
    );
  });

  it('asks for a separate note when one late invoice has several others', () => {
    expect(lateNoteWarning('2026-12-16', [old1, newer, newer2], name)?.body).toBe(
      'INV-2025-001 is past its GST deadline, 30-11-2026. Make a separate note for the other invoices, so those still do.',
    );
  });

  it('counts the late ones when several are late and others are not', () => {
    expect(lateNoteWarning('2026-12-16', [old1, old2, newer], name)?.body).toBe(
      '2 of these invoices are past their GST deadline. Make a separate note for the others, so those still do.',
    );
  });
});

describe('invoicesBeingCredited (the server only counts an invoice the note has an item for)', () => {
  /* Only lines with a quantity (or a discount amount) above 0 are in the payload. */
  const itemsOf = (...invoiceIds: number[]) => invoiceIds.map((invoice_id) => ({ invoice_id }));

  it('leaves out a ticked invoice whose lines are all 0', () => {
    expect(invoicesBeingCredited([old1, newer], itemsOf(3))).toEqual([newer]);
  });

  it('does not warn for a late invoice ticked with 0 beside a newer one with 1', () => {
    const credited = invoicesBeingCredited([old1, newer], itemsOf(3));
    expect(lateNoteWarning('2026-12-16', credited, 'Ravi Stores')).toBeNull();
  });

  it('warns when the late invoice has a line above 0, and counts the others', () => {
    const credited = invoicesBeingCredited([old1, newer], itemsOf(1, 3));
    expect(lateNoteWarning('2026-12-16', credited, 'Ravi Stores')?.body).toContain('Make a separate note for the other invoice');
  });

  it('does not warn when every ticked invoice is 0', () => {
    expect(lateNoteWarning('2026-12-16', invoicesBeingCredited([old1, old2], []), 'Ravi Stores')).toBeNull();
  });

  it('keeps the order of the ticked invoices', () => {
    expect(invoicesBeingCredited([old2, old1, newer2], itemsOf(1, 2, 4))).toEqual([old2, old1, newer2]);
  });
});
