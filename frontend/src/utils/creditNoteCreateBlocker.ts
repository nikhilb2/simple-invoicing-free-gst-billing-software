export type CreditNoteCreateBlocker = {
  message: string;
  targetId: string;
  /** Where to go instead when targetId is not on the page (a serial list still loading, or all returned). */
  fallbackIds?: string[];
};

/** The ids a serial-numbered return line's picker gives its parts (see CreditNoteSerialList). */
export function serialTargetIds(lineIndex: number) {
  const prefix = `credit-line-serials-${lineIndex}`;
  return { first: `${prefix}-first`, list: `${prefix}-list`, picker: prefix };
}

/** The first required step to complete before a credit note can be created. */
export function creditNoteCreateBlocker({
  hasLedger,
  hasAvailableInvoices,
  hasInvoice,
  hasLineItems,
  hasAmount,
  creditNoteType,
  direction,
  firstLineSerial = false,
}: {
  hasLedger: boolean;
  hasAvailableInvoices: boolean;
  hasInvoice: boolean;
  hasLineItems: boolean;
  hasAmount: boolean;
  creditNoteType: 'return' | 'discount';
  direction: 'inward' | 'outward';
  /** The first line is a serial-numbered return line: its Credit qty is locked to the serials ticked (#1649). */
  firstLineSerial?: boolean;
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
    if (creditNoteType === 'return' && firstLineSerial) {
      const ids = serialTargetIds(0);
      return {
        message: 'Tick the serial numbers coming back.',
        targetId: ids.first,
        fallbackIds: [ids.list, ids.picker],
      };
    }
    return creditNoteType === 'discount'
      ? { message: 'Enter how much discount to give.', targetId: 'credit-line-input-0' }
      : { message: 'Enter how many items are coming back.', targetId: 'credit-line-input-0' };
  }
  return null;
}
