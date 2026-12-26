import EmptyState from '../components/EmptyState';
import type { useInvoiceFeedViewStore } from '../store/useInvoiceFeedViewStore';

export default function InvoiceSearchEmpty({ feed, fyLabel, onReset }: {
  feed: ReturnType<typeof useInvoiceFeedViewStore.getState>;
  fyLabel?: string;
  onReset: () => void;
}) {
  const {
    invoiceSearch, showCancelled, allowAllFY,
    setInvoiceSearch, setShowCancelled, setAllowAllFY,
  } = feed;

  if (showCancelled && allowAllFY) {
    return (
      <EmptyState
        message={`No invoices match “${invoiceSearch}”. Search covers invoice number, ledger, product and serial/IMEI — check the term, or clear the filters.`}
        action={{ label: 'Reset filters', onClick: onReset }}
      />
    );
  }

  const scope = !allowAllFY && fyLabel ? ` in ${fyLabel}` : '';
  const hidden = showCancelled ? 'Other years' : allowAllFY ? 'Cancelled bills' : 'Cancelled bills and other years';
  const label = showCancelled ? 'Search all years' : allowAllFY ? 'Search cancelled bills' : 'Search cancelled and all years';

  function widenSearch() {
    if (!showCancelled) setShowCancelled(true);
    if (!allowAllFY) setAllowAllFY(true);
  }

  return (
    <EmptyState
      message={`No invoices match “${invoiceSearch}”${scope}. ${hidden} are hidden.`}
      action={
        <>
          <button type="button" className="button button--primary" onClick={widenSearch}>{label}</button>
          <button type="button" className="button button--ghost" onClick={() => setInvoiceSearch('')}>Clear search</button>
        </>
      }
    />
  );
}
