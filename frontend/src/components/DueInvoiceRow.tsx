import { Link } from 'react-router-dom';
import type { Invoice } from '../types/api';
import formatCurrency from '../utils/formatting';
import { buildWhatsAppUrl, toWhatsAppNumber } from '../utils/phone';
import { buildWhatsAppReminderMessage } from '../utils/whatsappReminder';
import { billedAgoLabel, dueBadgeLabel, formatInvoiceDateLabel, isOverdueInvoice } from '../utils/invoiceDueDate.ts';
import { canRecordPayment } from '../utils/invoicePayment';
import OverdueBadge from './OverdueBadge';

interface DueInvoiceRowProps {
  invoice: Invoice;
  currencyCode: string;
  onPreview: (invoiceId: number) => void;
  onRecordPayment: (invoice: Invoice) => void;
}

/** Who owes whom once every unpaid bill between the two, both ways, is counted. */
function netInWords(net: number, currencyCode: string): string {
  if (Math.abs(net) < 0.005) return 'in all you are even';
  const amount = formatCurrency(Math.abs(net), currencyCode);
  return net < 0 ? `you owe ${amount} in all` : `they owe you ${amount} in all`;
}

/**
 * One bill on the Dues page. It leads with the customer and the amount still
 * due (outstanding_amount), not the bill total, and gives one obvious next
 * step: a labelled "Remind on WhatsApp" button. Without a saved phone number
 * the button still works (wa.me asks which contact) and the row says why.
 * A supplier's bill has nobody to remind, so it only offers "View bill".
 */
export default function DueInvoiceRow({ invoice, currencyCode, onPreview, onRecordPayment }: DueInvoiceRowProps) {
  const toPay = invoice.voucher_type === 'purchase';
  const currency = invoice.company_currency_code || currencyCode;
  const number = invoice.invoice_number || `#${invoice.id}`;
  const customer = invoice.ledger_name || 'Unknown ledger';
  const overdue = isOverdueInvoice(invoice, invoice.voucher_type);
  const noDueDate = !invoice.due_date;
  const ledgerPhone = invoice.ledger?.phone_number ?? null;
  const whatsappNumber = toWhatsAppNumber(ledgerPhone);
  const whatsappUrl = buildWhatsAppUrl(
    whatsappNumber,
    buildWhatsAppReminderMessage({
      customerName: invoice.ledger_name,
      invoiceNumber: number,
      outstandingAmount: invoice.outstanding_amount,
      currencyCode: currency,
      dueDate: invoice.due_date,
      invoiceDate: invoice.invoice_date,
      overdue,
    }),
  );
  const hasPhone = Boolean(whatsappNumber);
  // A phone is saved but is not a number WhatsApp can use (#1401): the hint
  // says so and points at the customer's page, instead of claiming none exists.
  const savedPhone = (ledgerPhone ?? '').trim();
  const unusablePhone = !whatsappNumber && savedPhone.length > 0;
  const received = Number(invoice.paid_amount ?? 0);
  const customerPath = invoice.ledger_id ? `/ledgers/${invoice.ledger_id}` : null;
  const ledgerNet = invoice.ledger_net_receivable ?? 0;
  // On a sale, what we owe the party; on a supplier's bill, what they owe us.
  const otherSide = toPay ? ledgerNet + (invoice.ledger_payable_amount ?? 0) : invoice.ledger_payable_amount ?? 0;

  return (
    <div className="invoice-row invoice-row--dues">
      <div className="invoice-row__meta">
        {customerPath ? (
          <Link className="invoice-row__ledger-name invoice-row__customer" to={customerPath}>{customer}</Link>
        ) : (
          <strong className="invoice-row__ledger-name invoice-row__customer">{customer}</strong>
        )}
        <span className="table-subtext">
          {number}
          {toPay && invoice.supplier_invoice_number ? ` · Supplier's bill ${invoice.supplier_invoice_number}` : null}
          {noDueDate ? (
            ` · No due date · ${billedAgoLabel(invoice.invoice_date)}`
          ) : (
            <>
              {' · due '}
              {formatInvoiceDateLabel(invoice.due_date)}
              {overdue ? ' ' : ' · '}
              {overdue ? <OverdueBadge invoice={invoice} voucherType={invoice.voucher_type} /> : <span className="table-subtext">{dueBadgeLabel(invoice.due_in_days)}</span>}
            </>
          )}
        </span>
        <span className="invoice-row__price">{formatCurrency(invoice.outstanding_amount, currency)} {toPay ? 'to pay' : 'due'}</span>
        <span className="table-subtext">
          Bill {formatCurrency(invoice.total_amount, currency)}
          {received >= 0.005 ? <>{' · '}{formatCurrency(received, currency)} {toPay ? 'paid' : 'received'}</> : null}
        </span>
        {(invoice.tds_amount ?? 0) > 0 ? (
          <span className="table-subtext">
            {invoice.voucher_type === 'purchase' ? 'Paid to supplier' : 'Received'}{' '}
            {formatCurrency(invoice.paid_amount, currency)}
            {' · '}
            {invoice.voucher_type === 'purchase' ? 'TDS deducted' : 'TDS deducted by customer'}{' '}
            {formatCurrency(invoice.tds_amount ?? 0, currency)}
          </span>
        ) : null}
        {otherSide >= 0.005 ? (
          <span className="table-subtext">
            {toPay ? (
              `${invoice.ledger_name || 'This party'} also owes you ${formatCurrency(otherSide, currencyCode)}, so ${netInWords(ledgerNet, currencyCode)}.`
            ) : (
              <>
                You also owe this party {formatCurrency(otherSide, currencyCode)} (net{' '}
                {formatCurrency(Math.abs(ledgerNet), currencyCode)}{' '}
                {ledgerNet > 0 ? 'receivable' : 'payable'})
              </>
            )}
          </span>
        ) : null}
      </div>
      <div className="invoice-row__actions">
        {!toPay ? <a
          className="button button--primary button--small invoice-row__remind"
          href={whatsappUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`WhatsApp reminder to ${invoice.ledger_name || 'customer'}`}
        >
          Remind on WhatsApp
        </a> : null}
        {!toPay ? <div className="invoice-row__no-phone">
          {hasPhone ? (
            <small className="field-hint">WhatsApp number: {ledgerPhone}</small>
          ) : (
            <>
              {unusablePhone ? (
                <small className="field-hint">
                  The saved phone number &quot;{savedPhone.length > 30 ? `${savedPhone.slice(0, 30)}…` : savedPhone}&quot; is not a number WhatsApp can use. WhatsApp will ask you to choose the contact.
                </small>
              ) : (
                <small className="field-hint">No phone number saved. WhatsApp will ask you to choose the contact.</small>
              )}
              {customerPath ? (
                <Link className="link-button link-button--tap" to={customerPath}>{unusablePhone ? 'Fix phone number' : 'Add phone number'}</Link>
              ) : null}
            </>
          )}
        </div> : null}
        <div className="invoice-row__action-pair">
          {canRecordPayment(invoice) ? (
            <button
              type="button"
              className="button button--secondary button--small"
              onClick={() => onRecordPayment(invoice)}
              aria-label={`Payment received for invoice ${number}`}
            >
              Payment received
            </button>
          ) : null}
          <button
            type="button"
            className="button button--ghost button--small"
            onClick={() => onPreview(invoice.id)}
          >
            View bill
          </button>
        </div>
      </div>
    </div>
  );
}
