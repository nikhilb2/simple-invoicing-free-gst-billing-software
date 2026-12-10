import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import type { MissingHsnExportItem } from '../utils/gstr1MissingHsn';

type Props = {
  items: MissingHsnExportItem[];
  otherBlockingErrors?: boolean;
  showAll: boolean;
  checking: boolean;
  onToggleShowAll: () => void;
  onCheckAgain: () => void;
};

function billsLabel(invoiceNumbers: string[], creditNotes: MissingHsnExportItem['creditNotes']): string {
  const visible = invoiceNumbers
    .slice(0, 6)
    .map((number) => (creditNotes?.[number]?.length ? `${number} (credit note)` : number));
  const remaining = invoiceNumbers.length - visible.length;
  return remaining > 0 ? `${visible.join(', ')} and ${remaining} more` : visible.join(', ');
}

/** One line per bill that has an active credit note, across every item. */
function creditNoteBills(items: MissingHsnExportItem[]): { invoiceNumber: string; notes: string[] }[] {
  const byBill = new Map<string, string[]>();
  for (const item of items) {
    for (const [invoiceNumber, notes] of Object.entries(item.creditNotes ?? {})) {
      byBill.set(invoiceNumber, notes);
    }
  }
  return [...byBill.entries()]
    .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))
    .map(([invoiceNumber, notes]) => ({ invoiceNumber, notes }));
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
                  {item.itemName}
                </Link>
              ) : (
                <span className="gstr1-missing-hsn-item-name" title={item.itemName}>
                  {item.itemName}
                </span>
              )}
            </div>
            <div className="gstr1-missing-hsn-row__bills">
              {billsLabel(item.invoiceNumbers, item.creditNotes)}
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
              <li key={bill.invoiceNumber}>
                {bill.invoiceNumber}: credit {bill.notes.length === 1 ? 'note' : 'notes'} {bill.notes.join(', ')}
              </li>
            ))}
            {hiddenCreditBills > 0 ? <li className="gstr1-missing-hsn-credit__more">and {hiddenCreditBills} more</li> : null}
          </ul>
          <ol className="gstr1-missing-hsn-credit__steps">
            <li>
              Open Credit / Debit Notes and cancel the credit note. The returned items go back out of stock and the
              credit is taken off, until you make the note again in step 3.
            </li>
            <li>Open the bill and save it again.</li>
            <li>Make the credit note again with the same date. It gets a new number.</li>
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
