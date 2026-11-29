import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { DeliveryChallan, Quotation } from '../types/api';
import CreditNotePreview from './CreditNotePreview';
import DeliveryChallanPreview from './DeliveryChallanPreview';
import PaymentReceiptPreview from './PaymentReceiptPreview';
import QuotationPreview from './QuotationPreview';

// Render every preview in its phone layout, where the split title is used.
vi.mock('../hooks/useMediaQuery', () => ({
  default: () => true,
  PHONE_QUERY: '(max-width: 640px)',
  NARROW_QUERY: '(max-width: 720px)',
}));

function render(node: React.ReactNode) {
  return renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}>{node}</QueryClientProvider>);
}

function expectSplitTitle(html: string, fullTitle: string, noun: string, number: string) {
  expect(html).toContain(`aria-label="${fullTitle}"`);
  expect(html).toMatch(
    new RegExp(`<span class="nav-panel__title-noun">${noun}</span> <span class="nav-panel__title-number">${number}</span>`),
  );
}

describe('preview phone titles', () => {
  it('splits the delivery challan title', () => {
    const challan = { id: 1, challan_number: 'DC-2026-001', status: 'active' } as unknown as DeliveryChallan;
    expectSplitTitle(render(<DeliveryChallanPreview challan={challan} onClose={() => {}} />),
      'Delivery Challan DC-2026-001', 'Challan', 'DC-2026-001');
  });

  it('splits the quotation title', () => {
    const quotation = { id: 1, document_type: 'quotation', quotation_number: 'QT-2026-001', status: 'open' } as unknown as Quotation;
    expectSplitTitle(render(<QuotationPreview quotation={quotation} onClose={() => {}} />),
      'Quotation QT-2026-001', 'Quotation', 'QT-2026-001');
  });

  it('splits the proforma title with the short noun', () => {
    const quotation = { id: 1, document_type: 'proforma', quotation_number: 'PI-2026-001', status: 'open' } as unknown as Quotation;
    expectSplitTitle(render(<QuotationPreview quotation={quotation} onClose={() => {}} />),
      'Proforma invoice PI-2026-001', 'Proforma', 'PI-2026-001');
  });

  it('splits the credit note title', () => {
    expectSplitTitle(render(<CreditNotePreview creditNoteId={1} creditNoteNumber="CN-2026-001" onClose={() => {}} />),
      'Credit Note CN-2026-001', 'Credit note', 'CN-2026-001');
  });

  it('splits the debit note title', () => {
    expectSplitTitle(render(<CreditNotePreview creditNoteId={1} creditNoteNumber="DN-2026-001" documentLabel="Debit Note" onClose={() => {}} />),
      'Debit Note DN-2026-001', 'Debit note', 'DN-2026-001');
  });

  it('splits the receipt title', () => {
    expectSplitTitle(render(<PaymentReceiptPreview paymentId={1} paymentNumber="RCP-2026-001" onClose={() => {}} />),
      'Receipt RCP-2026-001', 'Receipt', 'RCP-2026-001');
  });
});
