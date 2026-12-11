import { Link } from 'react-router-dom';
import { invoiceCreditChipContent } from '../common/invoiceCreditStatus';
import type { Invoice } from '../types/api';
import formatCurrency from '../utils/formatting';

type Props = {
  invoice: Pick<Invoice, 'id' | 'voucher_type' | 'credit_status' | 'credit_notes' | 'credited_amount' | 'company_currency_code'>;
  currencyCode: string;
  className?: string;
};

/** A pill on a bill that has an active credit (or debit) note; links to the note (#1708). Nothing when there is none. */
export default function InvoiceCreditChip({ invoice, currencyCode, className }: Props) {
  const chip = invoiceCreditChipContent(
    invoice,
    (amount) => formatCurrency(amount, invoice.company_currency_code || currencyCode),
  );
  if (!chip) return null;
  return (
    <Link
      to={chip.to}
      className={`invoice-credit-chip${className ? ` ${className}` : ''}`}
      style={{ background: chip.meta.background, color: chip.meta.color }}
      data-testid="invoice-credit-chip"
      // The card and the table row open the bill on a click; the chip goes to the note instead.
      onClick={(event) => event.stopPropagation()}
    >
      {chip.text}
    </Link>
  );
}
