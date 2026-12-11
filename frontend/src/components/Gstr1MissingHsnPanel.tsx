import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { dayMonthYear, monthYear, type EarlierBill, type MissingHsnExportItem } from '../utils/gstr1MissingHsn';

type Props = {
  items: MissingHsnExportItem[];
  otherBlockingErrors?: boolean;
  showAll: boolean;
  checking: boolean;
  onToggleShowAll: () => void;
  onCheckAgain: () => void;
};

function billLabel(number: string, item: MissingHsnExportItem): string {
  const earlier = item.earlierBills?.[number];
  if (earlier) {
    const dated = dayMonthYear(earlier.billDate);
    return dated ? `${number} (credit note, bill dated ${dated})` : `${number} (credit note)`;
  }
  return item.creditNotes?.[number]?.length ? `${number} (credit note)` : number;
}

function billsLabel(item: MissingHsnExportItem): string {
  const visible = item.invoiceNumbers.slice(0, 6).map((number) => billLabel(number, item));
  const remaining = item.invoiceNumbers.length - visible.length;
  return remaining > 0 ? `${visible.join(', ')} and ${remaining} more` : visible.join(', ');
}

type CreditNoteBill = { invoiceNumber: string; notes: string[]; earlier?: EarlierBill };

/** One line per bill that has an active credit note, across every item. */
function creditNoteBills(items: MissingHsnExportItem[]): CreditNoteBill[] {
  const byBill = new Map<string, CreditNoteBill>();
  for (const item of items) {
    for (const [invoiceNumber, notes] of Object.entries(item.creditNotes ?? {})) {
      byBill.set(invoiceNumber, { invoiceNumber, notes });
    }
    for (const [invoiceNumber, earlier] of Object.entries(item.earlierBills ?? {})) {
      // Two items on one note give the bill twice; keep every note once.
      const seen = byBill.get(invoiceNumber)?.earlier?.creditNotes ?? [];
      const creditNotes = [...seen, ...earlier.creditNotes.filter((note) => !seen.some((s) => s.number === note.number))];
      byBill.set(invoiceNumber, {
        invoiceNumber,
        notes: creditNotes.map((note) => note.number),
        earlier: { ...earlier, creditNotes },
      });
    }
  }
  return [...byBill.values()].sort((a, b) => a.invoiceNumber.localeCompare(b.invoiceNumber, undefined, { numeric: true }));
}

function creditNoteBillLine(bill: CreditNoteBill): string {
  const noun = `credit ${bill.notes.length === 1 ? 'note' : 'notes'}`;
  if (!bill.earlier) return `${bill.invoiceNumber}: ${noun} ${bill.notes.join(', ')}`;

  const month = monthYear(bill.earlier.billDate);
  const where = month ? `${bill.invoiceNumber} (${month}, before this return)` : bill.invoiceNumber;
  const dates = new Set(bill.earlier.creditNotes.map((note) => dayMonthYear(note.date)));
  const notes = dates.size === 1
    ? `${bill.notes.join(', ')}${[...dates][0] ? `, dated ${[...dates][0]}` : ''}`
    : bill.earlier.creditNotes.map((note) => `${note.number}, dated ${dayMonthYear(note.date)}`).join('; ');
  return `${where}: ${noun} ${notes}`;
}

/** Step 3. A note on an earlier bill must keep its date, or it falls into another return (#1690). */
function remakeStep(bills: CreditNoteBill[]): string {
  const earlier = bills.filter((bill) => bill.earlier);
  if (earlier.length === 0) return 'Make the credit note again with the same date. It gets a new number.';

  const notes = earlier.flatMap((bill) => bill.earlier?.creditNotes ?? []);
  const dates = new Set(notes.map((note) => dayMonthYear(note.date)));
  const [date] = [...dates];
  if (earlier.length === bills.length && dates.size === 1 && date) {
    return notes.length === 1
      ? `Make the credit note again with the same date, ${date}, so it stays in this return. It gets a new number.`
      : `Make the credit notes again with the same date, ${date}, so they stay in this return. Each gets a new number.`;
  }
  return 'Make each credit note again with the date it had, so it stays in this return. It gets a new number.';
}

export default function Gstr1MissingHsnPanel({
  items,
  otherBlockingErrors = false,
  showAll,
  checking,
  onToggleShowAll,
  onCheckAgain,
}: Props) {
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  const visibleItems = showAll ? items : items.slice(0, 5);
  const count = items.length;
  const creditBills = creditNoteBills(items);
  const shownCreditBills = creditBills.slice(0, 6);
  const hiddenCreditBills = creditBills.length - shownCreditBills.length;

  return (
    <section className="form-error gstr1-missing-hsn-panel" aria-labelledby="gstr1-missing-hsn-title">
      <h2
        id="gstr1-missing-hsn-title"
        ref={headingRef}
        className="gstr1-missing-hsn-panel__title"
        tabIndex={-1}
      >
        Add HSN/SAC to {count} {count === 1 ? 'item' : 'items'} before exporting
      </h2>
      <p className="gstr1-missing-hsn-panel__intro">Open each item and save its HSN/SAC code.</p>
      {otherBlockingErrors ? (
        <p className="gstr1-missing-hsn-panel__other-errors">
          Other problems also block the export. After the HSN/SAC codes, press Back and run Validate.
        </p>
      ) : null}

      <ul className="gstr1-missing-hsn-list">
        {visibleItems.map((item) => (
          <li className="gstr1-missing-hsn-row" key={item.key}>
            <div className="gstr1-missing-hsn-row__name">
              {item.productId !== null ? (
                <Link
                  to={`/catalogue?product_id=${item.productId}`}
                  target="_blank"
                  rel="noopener"
                  title={item.itemName}
                  aria-label={`Edit ${item.itemName} (opens in a new tab)`}
                  className="gstr1-missing-hsn-item-link"
                >
                  <span className="gstr1-missing-hsn-item-text">{item.itemName}</span>
                </Link>
              ) : (
                <span className="gstr1-missing-hsn-item-name" title={item.itemName}>
                  {item.itemName}
                </span>
              )}
            </div>
            <div className="gstr1-missing-hsn-row__bills">
              {billsLabel(item)}
            </div>
          </li>
        ))}
      </ul>

      {count > 5 ? (
        <button
          type="button"
          className="button button--ghost button--small gstr1-missing-hsn-show"
          style={{ minHeight: '44px' }}
          aria-expanded={showAll}
          onClick={onToggleShowAll}
        >
          {showAll ? 'Show fewer items' : `Show all ${count} items`}
        </button>
      ) : null}

      <p className="gstr1-missing-hsn-panel__footer">Then open each bill and save it again.</p>
      {creditBills.length > 0 ? (
        <div className="form-error gstr1-missing-hsn-credit">
          <p className="gstr1-missing-hsn-credit__title">
            A bill with a credit note can't be saved until the credit note is cancelled
          </p>
          <ul className="gstr1-missing-hsn-credit__bills">
            {shownCreditBills.map((bill) => (
              <li key={bill.invoiceNumber}>{creditNoteBillLine(bill)}</li>
            ))}
            {hiddenCreditBills > 0 ? <li className="gstr1-missing-hsn-credit__more">and {hiddenCreditBills} more</li> : null}
          </ul>
          <ol className="gstr1-missing-hsn-credit__steps">
            <li>
              Open Credit / Debit Notes and cancel the credit note. The returned items go back out of stock and the
              credit is taken off, until you make the note again in step 3.
            </li>
            <li>Open the bill and save it again.</li>
            <li>{remakeStep(creditBills)}</li>
          </ol>
          <p className="gstr1-missing-hsn-credit__then">Then press Check again.</p>
        </div>
      ) : null}
      <button
        type="button"
        className="button button--secondary gstr1-missing-hsn-check"
        onClick={onCheckAgain}
        disabled={checking}
      >
        {checking ? 'Checking…' : 'Check again'}
      </button>
    </section>
  );
}
