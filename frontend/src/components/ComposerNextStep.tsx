import {
  canStartTour,
  composerNextStep,
  FIRST_BILL_REASSURANCE,
  mayNeedFirstInvoiceHelp,
  showComposerNextStep,
} from '../features/firstInvoiceTour/tourSteps';
import { useAuthStore } from '../store/useAuthStore';
import { useCompanyHasInvoice } from '../features/firstInvoiceTour/useCompanyHasInvoice';
import { useFirstInvoiceTourStore } from '../store/useFirstInvoiceTourStore';

/** The line itself, and "Show me how" for people who can finish the walkthrough. */
export function ComposerNextStepHint({
  ledgerChosen,
  productChosen,
  onShowMeHow,
  showFirstItemHint = false,
}: {
  ledgerChosen: boolean;
  productChosen: boolean;
  onShowMeHow?: () => void;
  /** While "Add your first item" is on the page (#1800). */
  showFirstItemHint?: boolean;
}) {
  return (
    <div className="composer-next-step" data-testid="composer-next-step">
      <p className="field-hint composer-next-step__line">{composerNextStep({ ledgerChosen, productChosen })}</p>
      {showFirstItemHint ? <p className="field-hint composer-next-step__hint">{FIRST_BILL_REASSURANCE}</p> : null}
      {onShowMeHow ? (
        <button type="button" className="link-button link-button--tap composer-next-step__action" onClick={onShowMeHow}>
          Show me how
        </button>
      ) : null}
    </div>
  );
}

/**
 * After "Exit walkthrough" the composer used to say nothing about what to do
 * next, and the walkthrough could not be started again (#963 §5). While the
 * company has no invoice and the walkthrough is not running, this says what is
 * next and offers to start it again.
 */
export default function ComposerNextStep({
  isNewSalesInvoice,
  ledgerChosen,
  productChosen,
  showFirstItemHint = false,
}: {
  isNewSalesInvoice: boolean;
  ledgerChosen: boolean;
  productChosen: boolean;
  showFirstItemHint?: boolean;
}) {
  const status = useAuthStore((state) => state.firstInvoiceTourStatus);
  const companyRole = useAuthStore((state) => state.companyRole);
  const userEmail = useAuthStore((state) => state.userEmail);
  const phase = useFirstInvoiceTourStore((state) => state.phase);
  const owner = useFirstInvoiceTourStore((state) => state.owner);
  const start = useFirstInvoiceTourStore((state) => state.start);
  const tourRunning = phase === 'running' && owner === userEmail;

  const hasInvoice = useCompanyHasInvoice(isNewSalesInvoice && mayNeedFirstInvoiceHelp(status));

  const show = showComposerNextStep({
    tourRunning,
    hasInvoice: hasInvoice ?? null,
    isNewSalesInvoice,
  });
  if (!show) return null;

  return <ComposerNextStepHint ledgerChosen={ledgerChosen} productChosen={productChosen} onShowMeHow={canStartTour(companyRole) ? start : undefined} showFirstItemHint={showFirstItemHint} />;
}
