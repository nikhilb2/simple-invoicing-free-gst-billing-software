export type CreditNoteCreateBlocker = {
  message: string;
  targetId: string;
  /** Focused when the target is not on the page (yet), such as a serial list still loading. */
  fallbackTargetId?: string;
};

/** The first required step to complete before a credit note can be created. */
export function creditNoteCreateBlocker({
  hasLedger,
  hasAvailableInvoices,
  hasInvoice,
  hasLineItems,
  hasAmount,
  creditNoteType,
  direction,
  firstLineIsSerial,
}: {
  hasLedger: boolean;
  hasAvailableInvoices: boolean;
  hasInvoice: boolean;
  hasLineItems: boolean;
  hasAmount: boolean;
  creditNoteType: 'return' | 'discount';
  direction: 'inward' | 'outward';
  /** The first selected return line takes its quantity from ticked serials (#1649). */
  firstLineIsSerial: boolean;
}): CreditNoteCreateBlocker | null {
  if (!hasLedger) {
    return { message: 'Pick who this credit note is for.', targetId: 'credit-note-ledger' };
  }
  if (!hasAvailableInvoices) {
    const noun = direction === 'inward' ? 'supplier' : 'customer';
    return {
      message: `This ${noun} has no bills to credit. Pick another ${noun}.`,
      targetId: 'credit-note-ledger',
    };
  }
  if (!hasInvoice || !hasLineItems) {
    return { message: 'Pick the bill the goods came from.', targetId: 'credit-note-first-invoice' };
  }
  if (!hasAmount) {
    if (creditNoteType === 'discount') {
      return { message: 'Enter how much discount to give.', targetId: 'credit-line-input-0' };
    }
    // A serial line's quantity box is locked (#1603): the serials are the input,
    // so the hint and the tap have to go there (#1649). The list is the fallback
    // while it loads or when every unit on the bill has already been returned.
    if (firstLineIsSerial) {
      return {
        message: 'Tick the serial numbers coming back.',
        targetId: 'credit-line-serials-0-first',
        fallbackTargetId: 'credit-line-serials-0-list',
      };
    }
    return { message: 'Enter how many items are coming back.', targetId: 'credit-line-input-0' };
  }
  return null;
}
