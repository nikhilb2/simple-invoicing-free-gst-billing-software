/**
 * What a name typed into the Customer (or Supplier) box and not picked comes
 * to against the saved ledgers (#1252). Pure, so the rules can be tested
 * without a DOM. Same shape as the item box's rules (typedItemMatch.ts, #1297),
 * shared by the box (pick on blur, the list filter) and the invoice page (the
 * message under the box and the check on Create invoice).
 *
 * - `exact`: exactly one ledger's name is the typed text (trimmed, any case),
 *   or the text is the box's own label for it, `Name (GSTIN)`. A GSTIN alone is
 *   not a name, so it does not count as exact.
 * - `several`: two ledgers have exactly that name, or none does and the text is
 *   part of one or more (name or GSTIN, as the list filters them). A part of
 *   just one ("Gupta" for "Gupta Kirana") most likely means it, so it is not
 *   offered as a new name; count is then 1.
 * - `none`: nothing to pick, so the name isn't saved yet.
 */
export type MatchableLedger = { id: number; name: string; gst?: string | null };

export type TypedLedgerMatch<L extends MatchableLedger = MatchableLedger> =
  | { kind: 'empty' }
  | { kind: 'exact'; ledger: L }
  | { kind: 'several'; count: number }
  | { kind: 'none' };

function unique<L extends MatchableLedger>(ledgers: readonly L[]): L[] {
  return [...new Map(ledgers.map((ledger) => [ledger.id, ledger])).values()];
}

/** The ledgers the list shows for this text: name or GSTIN contains it, any case. */
export function ledgersContaining<L extends MatchableLedger>(text: string, ledgers: readonly L[]): L[] {
  const typed = text.trim().toLowerCase();
  if (!typed) return [];
  return unique(ledgers.filter((ledger) => `${ledger.name} ${ledger.gst || ''}`.toLowerCase().includes(typed)));
}

export function matchTypedLedger<L extends MatchableLedger>(text: string, ledgers: readonly L[]): TypedLedgerMatch<L> {
  const typed = text.trim().toLowerCase();
  if (!typed) return { kind: 'empty' };
  const exact = unique(ledgers.filter((ledger) => ledger.name.trim().toLowerCase() === typed
    || (ledger.gst ? `${ledger.name} (${ledger.gst})`.toLowerCase() === typed : false)));
  if (exact.length === 1) return { kind: 'exact', ledger: exact[0] };
  if (exact.length > 1) return { kind: 'several', count: exact.length };
  const containing = ledgersContaining(typed, ledgers);
  return containing.length >= 1 ? { kind: 'several', count: containing.length } : { kind: 'none' };
}

/** What the page asked the server about a typed name, when the loaded ledgers are only the first page. `found` is null while it is asked. */
export type LedgerLookup<L extends MatchableLedger = MatchableLedger> = { name: string; found: L[] | null };

/**
 * The Customer box's problem after Create invoice was refused, or null when a
 * ledger is picked.
 * - `customer`: nothing typed ("Choose a customer, or type a new name").
 * - `customer-unsaved` / `customer-ambiguous`: the typed text and what it came to.
 * - `customer-pending`: typed, and not settled yet (the server has not answered,
 *   or an exact name is about to be picked): nothing is said about the name.
 */
export type CustomerProblem =
  | { kind: 'customer' }
  | { kind: 'customer-unsaved'; name: string }
  | { kind: 'customer-ambiguous'; name: string; count: number }
  | { kind: 'customer-pending' };

export function customerProblem<L extends MatchableLedger>(
  pickedId: string,
  typedText: string,
  ledgers: readonly L[],
  lookup: LedgerLookup<L> | undefined,
  ledgersMayBePartial: boolean,
): CustomerProblem | null {
  if (pickedId) return null;
  const name = typedText.trim();
  if (!name) return { kind: 'customer' };
  const asked = lookup !== undefined && lookup.name === name;
  const match = matchTypedLedger(name, [...(asked ? lookup.found ?? [] : []), ...ledgers]);
  if (match.kind === 'exact') return { kind: 'customer-pending' };
  if (match.kind === 'several') return { kind: 'customer-ambiguous', name, count: match.count };
  if (ledgersMayBePartial && !(asked && lookup.found !== null)) return { kind: 'customer-pending' };
  return { kind: 'customer-unsaved', name };
}
