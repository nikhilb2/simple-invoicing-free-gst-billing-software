import { Repeat } from 'lucide-react';
import type { Invoice } from '../types/api';
import { repeatChipTitle } from '../utils/invoiceRepeat';

/** "Monthly" on the bill that carries a monthly repeat (#1225): only the newest bill of a series. */
export default function RepeatChip({ invoice }: { invoice: Pick<Invoice, 'status' | 'repeat_day' | 'repeat_next_date'> }) {
  if (invoice.status !== 'active' || !invoice.repeat_next_date || !invoice.repeat_day) return null;
  const title = repeatChipTitle(invoice.repeat_day, invoice.repeat_next_date);
  return (
    <span className="repeat-chip" title={title} aria-label={title}>
      <Repeat size={14} aria-hidden="true" />
      Monthly
    </span>
  );
}
