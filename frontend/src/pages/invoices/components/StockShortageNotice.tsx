import type { Ref } from 'react';
import { Boxes } from 'lucide-react';
import { missingQuantity, type StockShortage } from '../../../features/invoices/stockShortage';
import type { StockUpdateStart } from '../../../store/useInvoiceComposerStore';

type StockShortageNoticeProps = {
  shortages: StockShortage[];
  /** Editing a saved bill: the wording talks about "this change". */
  editing: boolean;
  /** Serial-numbered products get their stock by scanning, so they stay out of the Add stock sheet. */
  isSerialTracked: (productId: number) => boolean;
  onAddStock: (start: StockUpdateStart) => void;
  noticeRef?: Ref<HTMLDivElement>;
  /** The first button, focused when the notice appears. */
  buttonRef?: Ref<HTMLButtonElement>;
};

/** The one-product Update stock form, opened for this item and asking for what it is missing. */
function oneItemStart(shortage: StockShortage): StockUpdateStart {
  return { productId: shortage.productId, quantity: missingQuantity(shortage), shortages: [shortage] };
}

/* A save refused for low stock: what is short, and the way to add it without
   losing the bill. */
export default function StockShortageNotice({
  shortages,
  editing,
  isSerialTracked,
  onAddStock,
  noticeRef,
  buttonRef,
}: StockShortageNoticeProps) {
  const stockShortage = shortages[0];
  if (!stockShortage) return null;
  const retry = (
    <p style={{ margin: 0 }}>
      Your bill stays as you filled it in. Add the stock, then tap {editing ? 'Update invoice' : 'Create invoice'} again.
    </p>
  );

  if (shortages.length === 1) {
    return (
      <div ref={noticeRef} className="form-error stock-shortage" role="alert" data-testid="stock-shortage">
        <p style={{ margin: 0 }}>
          {editing
            ? <>Only {stockShortage.available} {stockShortage.productName} in stock. This change needs {stockShortage.required} more.</>
            : <>Only {stockShortage.available} {stockShortage.productName} in stock. This bill needs {stockShortage.required}.</>}
        </p>
        {retry}
        <button
          ref={buttonRef}
          type="button"
          className="button button--secondary"
          style={{ minHeight: '44px' }}
          data-tour="add-stock"
          onClick={() => onAddStock(oneItemStart(stockShortage))}
        >
          <Boxes size={15} aria-hidden="true" />
          Add stock for {stockShortage.productName}
        </button>
        <p className="muted-text" style={{ margin: 0, fontSize: '0.82rem' }}>
          Don&apos;t count stock for this item? Turn off &quot;Maintain inventory&quot; in Products &amp; Stock.
        </p>
      </div>
    );
  }

  const rows = shortages.filter((shortage) => !isSerialTracked(shortage.productId));
  const serialItems = shortages.filter((shortage) => isSerialTracked(shortage.productId));
  const buttons: { key: string; label: string; start: StockUpdateStart }[] = [];
  if (rows.length >= 2) {
    buttons.push({
      key: 'all',
      label: `Add stock for ${rows.length} items`,
      start: { productId: rows[0].productId, quantity: missingQuantity(rows[0]), shortages: rows },
    });
  } else if (rows.length === 1) {
    buttons.push({ key: 'all', label: `Add stock for ${rows[0].productName}`, start: oneItemStart(rows[0]) });
  }
  for (const shortage of serialItems) {
    buttons.push({ key: `serial-${shortage.productId}`, label: `Add stock for ${shortage.productName}`, start: oneItemStart(shortage) });
  }

  return (
    <div ref={noticeRef} className="form-error stock-shortage" role="alert" data-testid="stock-shortage">
      <p style={{ margin: 0 }}>
        Not enough stock for {shortages.length} items {editing ? 'for this change' : 'on this bill'}:
      </p>
      <ul style={{ margin: 0, paddingLeft: '20px', display: 'grid', gap: '2px' }}>
        {shortages.map((shortage) => (
          <li key={shortage.productId}>
            <strong>{shortage.productName}</strong>: {shortage.available} in stock, bill needs {shortage.required}
          </li>
        ))}
      </ul>
      {retry}
      {buttons.map((button, index) => (
        <button
          key={button.key}
          ref={index === 0 ? buttonRef : undefined}
          type="button"
          className="button button--secondary"
          style={{ minHeight: '44px' }}
          data-tour={index === 0 ? 'add-stock' : undefined}
          onClick={() => onAddStock(button.start)}
        >
          <Boxes size={15} aria-hidden="true" />
          {button.label}
        </button>
      ))}
      <p className="muted-text" style={{ margin: 0, fontSize: '0.82rem' }}>
        Don&apos;t count stock for some of these? Turn off &quot;Maintain inventory&quot; in Products &amp; Stock.
      </p>
    </div>
  );
}
