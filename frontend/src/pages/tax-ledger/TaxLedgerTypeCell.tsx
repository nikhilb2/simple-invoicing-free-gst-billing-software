import type { TaxLedgerEntry } from '../../types/api';

/** The Type column: voucher badge, then the Credit Note tag and, for a late note, GST not counted (#1808). */
export default function TaxLedgerTypeCell({
  entry,
}: {
  entry: Pick<TaxLedgerEntry, 'source_voucher_type' | 'entry_type' | 'gst_excluded'>;
}) {
  const typeBadgeClass =
    entry.source_voucher_type === 'sales'
      ? 'invoice-type-badge invoice-type-badge--sales'
      : 'invoice-type-badge invoice-type-badge--purchase';
  // Only the rows with the second tag stack their tags; the others stay on one line.
  const excluded = entry.entry_type === 'credit_note' && entry.gst_excluded;
  return (
    <div className={excluded ? 'tax-ledger-type-cell tax-ledger-type-cell--stacked' : 'tax-ledger-type-cell'}>
      <span className={typeBadgeClass}>{entry.source_voucher_type}</span>
      {entry.entry_type === 'credit_note' ? (
        <span className="tax-ledger-note-tag">Credit Note</span>
      ) : null}
      {excluded ? (
        <span className="tax-ledger-note-tag tax-ledger-note-tag--excluded">GST not counted</span>
      ) : null}
    </div>
  );
}
