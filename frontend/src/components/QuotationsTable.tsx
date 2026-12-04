import { Link } from 'react-router-dom';
import type { Quotation } from '../types/api';
import formatCurrency, { formatDate } from '../utils/formatting';
import {
  QUOTATION_DOCUMENT_LABELS,
  QUOTATION_STATUS_LABELS,
  allowedQuotationActions,
  quotationStatusBadgeClass,
} from '../utils/quotationStatus';

type QuotationsTableProps = {
  quotations: Quotation[];
  onOpen: (quotation: Quotation) => void;
  onConvert: (quotation: Quotation) => void;
};

function validityNote(quotation: Quotation) {
  if (quotation.is_expired) {
    return <span className="error-text">Expired</span>;
  }
  if (!quotation.valid_until) {
    return <>No expiry</>;
  }
  return <>Valid until {formatDate(quotation.valid_until)}</>;
}

function QuotationCard({
  quotation,
  onOpen,
  onConvert,
}: {
  quotation: Quotation;
  onOpen: QuotationsTableProps['onOpen'];
  onConvert: QuotationsTableProps['onConvert'];
}) {
  const canConvert = allowedQuotationActions(quotation).includes('convert');
  return (
    <div
      className="panel quotations-card"
      data-testid={`quotation-card-${quotation.id}`}
      style={{ padding: '16px', minWidth: 0 }}
    >
      <div className="panel__header">
        <div>
          <p className="eyebrow">{QUOTATION_DOCUMENT_LABELS[quotation.document_type]}</p>
          <h3 className="nav-panel__title" style={{ fontSize: '1rem' }}>{quotation.quotation_number}</h3>
        </div>
        <span className={quotationStatusBadgeClass(quotation.display_status)}>
          {QUOTATION_STATUS_LABELS[quotation.display_status]}
        </span>
      </div>
      <p className="quotations-card__party">{quotation.ledger_name || '—'}</p>
      <p className="muted-text quotations-card__meta">
        {formatDate(quotation.quotation_date)}
        {' · '}
        {validityNote(quotation)}
        {quotation.converted_invoice_number ? (
          <>
            {' · '}
            <Link to={`/invoices-view?search=${encodeURIComponent(quotation.converted_invoice_number)}`}>
              {quotation.converted_invoice_number}
            </Link>
          </>
        ) : null}
      </p>
      <p className="quotations-card__amount">
        <strong>{formatCurrency(quotation.total_amount, quotation.company_currency_code || 'INR')}</strong>
      </p>
      <div className="quotations-card__actions">
        <button type="button" className="button button--secondary" onClick={() => onOpen(quotation)}>
          View
        </button>
        {canConvert ? (
          <button type="button" className="button button--primary" onClick={() => onConvert(quotation)}>
            Convert to invoice
          </button>
        ) : null}
      </div>
    </div>
  );
}

export default function QuotationsTable({ quotations, onOpen, onConvert }: QuotationsTableProps) {
  return (
    <>
    <div className="invoice-feed-table-wrap quotations-table">
      <table className="invoice-feed-table" data-testid="quotations-table">
        <thead>
          <tr>
            <th scope="col">Number</th>
            <th scope="col">Type</th>
            <th scope="col">Date</th>
            <th scope="col">Party</th>
            <th scope="col" style={{ textAlign: 'right' }}>Amount</th>
            <th scope="col">Valid until</th>
            <th scope="col">Status</th>
            <th scope="col">Invoice</th>
            <th scope="col" aria-label="Actions" />
          </tr>
        </thead>
        <tbody>
          {quotations.map((quotation) => {
            const canConvert = allowedQuotationActions(quotation).includes('convert');
            return (
              <tr key={quotation.id} data-testid={`quotation-row-${quotation.id}`}>
                <td style={{ whiteSpace: 'nowrap' }}>
                  <button type="button" className="link-button" onClick={() => onOpen(quotation)}>
                    {quotation.quotation_number}
                  </button>
                </td>
                <td>{QUOTATION_DOCUMENT_LABELS[quotation.document_type]}</td>
                <td style={{ whiteSpace: 'nowrap' }}>{formatDate(quotation.quotation_date)}</td>
                <td>{quotation.ledger_name || '—'}</td>
                <td style={{ textAlign: 'right' }}>
                  {formatCurrency(quotation.total_amount, quotation.company_currency_code || 'INR')}
                </td>
                <td style={{ whiteSpace: 'nowrap' }} className={quotation.is_expired ? 'error-text' : undefined}>
                  {quotation.valid_until ? formatDate(quotation.valid_until) : 'No expiry'}
                </td>
                <td>
                  <span className={quotationStatusBadgeClass(quotation.display_status)}>
                    {QUOTATION_STATUS_LABELS[quotation.display_status]}
                  </span>
                </td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  {quotation.converted_invoice_number ? (
                    <Link to={`/invoices-view?search=${encodeURIComponent(quotation.converted_invoice_number)}`}>
                      {quotation.converted_invoice_number}
                    </Link>
                  ) : '—'}
                </td>
                <td>
                  {canConvert ? (
                    <button
                      type="button"
                      className="button button--ghost button--small"
                      aria-label="Convert to invoice"
                      title="Convert to invoice"
                      onClick={() => onConvert(quotation)}
                    >
                      Convert
                    </button>
                  ) : null}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
    <div className="stack quotations-cards" data-testid="quotations-cards" style={{ gap: '12px' }}>
      {quotations.map((quotation) => (
        <QuotationCard
          key={quotation.id}
          quotation={quotation}
          onOpen={onOpen}
          onConvert={onConvert}
        />
      ))}
    </div>
    </>
  );
}
