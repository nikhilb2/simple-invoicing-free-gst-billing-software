import { Link } from 'react-router-dom';

export type EwayBillValidationError = {
  field: string;
  message: string;
  product_name?: string | null;
};

/** A missing-HSN item links to the Catalogue search for that exact product. */
export function EwayBillValidationMessage({
  error,
  onClose,
}: {
  error: EwayBillValidationError;
  onClose: () => void;
}) {
  if (!error.product_name) return <>{error.message}</>;
  return (
    <>
      {error.product_name} has no HSN code. Add it in{' '}
      <Link
        to={`/catalogue?q=${encodeURIComponent(error.product_name)}`}
        className="link-button eway-bill-validation-message__catalogue-link"
        onClick={onClose}
      >
        Catalogue
      </Link>
    </>
  );
}
