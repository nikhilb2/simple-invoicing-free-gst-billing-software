/** First box in the E-Way Bill window when a bill is at or below the company's limit (#1801). */
type Props = {
  /** `threshold_warning` from the precheck: the sentence under the title. */
  text: string;
  isChallan: boolean;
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

export function ewayServicesOnlyTitle(isChallan: boolean): string {
  return `This ${isChallan ? 'challan' : 'bill'} has only services, so it doesn’t need an E-Way Bill.`;
}

type NoticeBoxProps = { title: string; text: string; testId: string; onClose: () => void };

function NoticeBox({ title, text, testId, onClose }: NoticeBoxProps) {
  return (
    <div className="marketplace-note marketplace-note--emphasis in-app-notice eway-small-bill-notice" data-testid={testId}>
      <strong className="in-app-notice__title">{title}</strong>
      <span>{text}</span>
      <button type="button" className="button button--ghost button--small eway-small-bill-notice__close" onClick={onClose}>
        Close
      </button>
    </div>
  );
}

export default function EwayThresholdNotice({ text, isChallan, onClose }: Props) {
  return <NoticeBox title={ewayThresholdTitle(isChallan)} text={text} testId="eway-small-bill-notice" onClose={onClose} />;
}

/** The whole E-Way Bill window for a bill or challan with no goods on it (#1913). */
export function EwayServicesOnlyNotice({ isChallan, onClose }: Omit<Props, 'text'>) {
  return (
    <NoticeBox
      title={ewayServicesOnlyTitle(isChallan)}
      text="E-Way Bills are only for moving goods. Services (SAC codes) never need one."
      testId="eway-services-only-notice"
      onClose={onClose}
    />
  );
}
