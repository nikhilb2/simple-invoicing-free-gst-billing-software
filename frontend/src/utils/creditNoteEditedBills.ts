import { billWasEdited, lineIds } from './creditNoteDraft';

/**
 * A bill edited while a credit note is being filled in (#1818). Editing gives every line a
 * new id, so what was typed no longer belongs to a line. The bill is taken off the note and
 * the form says so, the same as after a reload (see creditNoteDraft.ts, #1796).
 */

/** The line ids each ticked bill had when it was ticked, by bill id. */
export type TickedLines = Record<number, number[]>;

type Bill = { id: number; ledger_id: number | null; invoice_number?: string | null; items: readonly { id: number }[] };

/**
 * What to remember about the ticked bills: keep what was remembered, add a bill ticked
 * since from the list as it is now, and forget a bill that is no longer ticked. A ticked bill
 * that is not in the list yet is remembered when it arrives.
 */
export function rememberTickedLines(known: TickedLines, ticked: readonly number[], bills: readonly Bill[]): TickedLines {
  const next: TickedLines = {};
  for (const id of ticked) {
    const lines = known[id] ?? (() => {
      const bill = bills.find((entry) => entry.id === id);
      return bill ? lineIds(bill) : undefined;
    })();
    if (lines) next[id] = lines;
  }
  return next;
}

/**
 * The ticked bills that were edited since they were ticked, in ticked order. A bill that is
 * gone from the list or was cancelled is not "edited": the form drops those by itself.
 */
export function editedTickedBills(input: {
  ticked: readonly number[];
  known: TickedLines;
  /** The list as just read. It holds active bills only. */
  fresh: readonly Bill[];
  ledgerId: string;
}): { id: number; label: string }[] {
  const edited: { id: number; label: string }[] = [];
  for (const id of input.ticked) {
    const bill = input.fresh.find((entry) => entry.id === id);
    const known = input.known[id];
    if (!bill || !known) continue;
    if (billWasEdited(bill, input.ledgerId, known)) edited.push({ id, label: bill.invoice_number || `#${id}` });
  }
  return edited;
}

export type EditedBillsNotice = {
  /** The bold first sentence. */
  headline: string;
  /** The rest of the box. */
  body: string;
};

/** The box under the invoice list, or null when no bill was taken off. */
export function editedBillsNotice(labels: readonly string[]): EditedBillsNotice | null {
  if (labels.length === 0) return null;
  if (labels.length === 1) {
    return {
      headline: `${labels[0]} was taken off: it was edited after you picked it.`,
      body: 'Tick it again and check the quantity.',
    };
  }
  return {
    headline: `${labels.length} invoices were taken off: they were edited after you picked them.`,
    body: 'Tick them again and check the quantities.',
  };
}

/** The box belongs to one form: it goes when a bill is ticked or unticked, or the customer or direction changes. */
export type EditedBillsMark = { labels: string[]; ledgerId: string; direction: string; remaining: number[] };

export function editedBillsMarkHolds(
  mark: EditedBillsMark | null,
  form: { ledgerId: string; direction: string; ticked: readonly number[] },
): boolean {
  return mark !== null
    && mark.ledgerId === form.ledgerId
    && mark.direction === form.direction
    && mark.remaining.join() === form.ticked.join();
}
