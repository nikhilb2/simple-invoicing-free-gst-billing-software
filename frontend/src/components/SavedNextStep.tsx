import { Link } from 'react-router-dom';
import { INVOICE_PATH } from '../features/firstInvoiceTour/tourSteps';
import { isFirstRun } from '../utils/getStarted';

/**
 * After Settings → Company is saved, a business with no invoice yet gets one
 * button to the first invoice (#1648). Unknown (loading or failed lookup) is
 * never a first run, and neither is a role that cannot start an invoice.
 */
export default function SavedNextStep({
  saved,
  hasInvoice,
  canCreate,
}: {
  saved: boolean;
  hasInvoice: boolean | undefined;
  canCreate: boolean;
}) {
  if (!saved || !canCreate || !isFirstRun(hasInvoice)) return null;
  return (
    <div className="form-save-next" role="status">
      <p className="form-save-next__text">
        <strong>Saved.</strong> Next: create your first invoice.
      </p>
      <Link to={INVOICE_PATH} className="button button--primary form-save-next__button">
        Create your first invoice
      </Link>
    </div>
  );
}
