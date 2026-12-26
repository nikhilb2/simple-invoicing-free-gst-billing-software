import { renderToString } from 'react-dom/server';
import { expect, it } from 'vitest';
import { useInvoiceFeedViewStore } from '../store/useInvoiceFeedViewStore';
import InvoiceSearchEmpty from './InvoiceSearchEmpty';

it.each([
  [false, false, ' in 2026-27. Cancelled bills and other years are hidden.', 'Search cancelled and all years'],
  [true, false, ' in 2026-27. Other years are hidden.', 'Search all years'],
  [false, true, '. Cancelled bills are hidden.', 'Search cancelled bills'],
  [true, true, '. Search covers invoice number', 'Reset filters'],
] as const)('explains search scope with cancelled=%s and all years=%s', (showCancelled, allowAllFY, message, label) => {
  const feed = { ...useInvoiceFeedViewStore.getState(), invoiceSearch: 'INV-5', showCancelled, allowAllFY };
  const html = renderToString(<InvoiceSearchEmpty feed={feed} fyLabel="2026-27" onReset={() => {}} />);
  expect(html).toContain(`No invoices match “INV-5”${message}`);
  expect(html).toContain(label);
  expect(html.includes('Clear search')).toBe(!showCancelled || !allowAllFY);
});
