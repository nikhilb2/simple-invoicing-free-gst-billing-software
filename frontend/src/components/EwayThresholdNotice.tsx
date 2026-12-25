/** First box in the E-Way Bill window when a bill is at or below the company's limit (#1801) or services-only (#1913). */
type Props = {
  /** Notice sentence under the title. */
  text: string;
  isChallan: boolean;
  /** Optional custom heading; defaults to the below-threshold heading. */
  title?: string;
  /** Optional data-testid override; defaults to `eway-small-bill-notice`. */
  testId?: string;
  /** Closes the E-Way Bill window only. */
  onClose: () => void;
};

export function ewayThresholdTitle(isChallan: boolean): string {
  return `This ${isChallan ? 'challan' : 'bill'} probably doesn’t need an E-Way Bill.`;
}

/** Title of the red box. Without the first box it keeps "⚠️ Issues to fix". */
export function ewayIssuesTitle(count: number, noticeShown: boolean): string {
  if (!noticeShown) return '⚠️ Issues to fix';
  return count >= 2 ? 'Still need one? Fix these first' : 'Still need one? Fix this first';
}

export default function EwayThresholdNotice({ text, isChallan, title, testId = 'eway-small-bill-notice', onClose }: Props) {
  return (
    <div className="marketplace-note marketplace-note--emphasis in-app-notice eway-small-bill-notice" data-testid={testId}>
      <strong className="in-app-notice__title">{title ?? ewayThresholdTitle(isChallan)}</strong>
      <span>{text}</span>
      <button type="button" className="button button--ghost button--small eway-small-bill-notice__close" onClick={onClose}>
        Close
      </button>
    </div>
  );
}
