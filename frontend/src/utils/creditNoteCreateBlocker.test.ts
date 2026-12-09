import { describe, expect, it } from 'vitest';
import { creditNoteCreateBlocker } from './creditNoteCreateBlocker.ts';

describe('creditNoteCreateBlocker (issue 1582)', () => {
  const ready = {
    hasLedger: true,
    hasAvailableInvoices: true,
    hasInvoice: true,
    hasLineItems: true,
    hasAmount: true,
    creditNoteType: 'return' as const,
    direction: 'outward' as const,
  };

  it('asks for the customer or supplier first', () => {
    expect(creditNoteCreateBlocker({ ...ready, hasLedger: false })).toEqual({
      message: 'Pick who this credit note is for.',
      targetId: 'credit-note-ledger',
    });
  });

  it('asks for another customer when the selected customer has no bills', () => {
    expect(creditNoteCreateBlocker({ ...ready, hasAvailableInvoices: false })).toEqual({
      message: 'This customer has no bills to credit. Pick another customer.',
      targetId: 'credit-note-ledger',
    });
  });

  it('asks for another supplier when the selected supplier has no bills', () => {
    expect(creditNoteCreateBlocker({ ...ready, hasAvailableInvoices: false, direction: 'inward' })).toEqual({
      message: 'This supplier has no bills to credit. Pick another supplier.',
      targetId: 'credit-note-ledger',
    });
  });

  it('asks for a bill before an amount', () => {
    expect(creditNoteCreateBlocker({ ...ready, hasInvoice: false, hasAmount: false })).toEqual({
      message: 'Pick the bill the goods came from.',
      targetId: 'credit-note-first-invoice',
    });
  });

  it('does not ask for a quantity when the selected invoice has no line inputs', () => {
    expect(creditNoteCreateBlocker({ ...ready, hasLineItems: false, hasAmount: false })).toEqual({
      message: 'Pick the bill the goods came from.',
      targetId: 'credit-note-first-invoice',
    });
  });

  it('asks for a return quantity when the selected bill has no amount', () => {
    expect(creditNoteCreateBlocker({ ...ready, hasAmount: false })).toEqual({
      message: 'Enter how many items are coming back.',
      targetId: 'credit-line-input-0',
    });
  });

  it('asks for a discount amount for discount notes', () => {
    expect(creditNoteCreateBlocker({ ...ready, hasAmount: false, creditNoteType: 'discount' })).toEqual({
      message: 'Enter how much discount to give.',
      targetId: 'credit-line-input-0',
    });
  });

  it('returns no blocker once all required steps are complete', () => {
    expect(creditNoteCreateBlocker(ready)).toBeNull();
  });
});

describe('creditNoteCreateBlocker on a serial-numbered return line (issue 1649)', () => {
  const nothingEntered = {
    hasLedger: true,
    hasAvailableInvoices: true,
    hasInvoice: true,
    hasLineItems: true,
    hasAmount: false,
    creditNoteType: 'return' as const,
    direction: 'outward' as const,
  };

  it('asks for serial numbers and targets the first tickable one when the first line is a serial line', () => {
    expect(creditNoteCreateBlocker({ ...nothingEntered, firstLineSerial: true })).toEqual({
      message: 'Tick the serial numbers coming back.',
      targetId: 'credit-line-serials-0-first',
      fallbackIds: ['credit-line-serials-0-list', 'credit-line-serials-0'],
    });
  });

  it('still asks for a quantity when the first line is a normal line', () => {
    expect(creditNoteCreateBlocker({ ...nothingEntered, firstLineSerial: false })).toEqual({
      message: 'Enter how many items are coming back.',
      targetId: 'credit-line-input-0',
    });
  });

  it('leaves a discount note unchanged even on a serial line', () => {
    expect(
      creditNoteCreateBlocker({ ...nothingEntered, creditNoteType: 'discount', firstLineSerial: true }),
    ).toEqual({ message: 'Enter how much discount to give.', targetId: 'credit-line-input-0' });
  });

  it('has nothing to say once a serial is ticked', () => {
    expect(creditNoteCreateBlocker({ ...nothingEntered, hasAmount: true, firstLineSerial: true })).toBeNull();
  });
});
