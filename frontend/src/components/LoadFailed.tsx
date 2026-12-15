import EmptyState from './EmptyState';
import { LOAD_FAILED_RETRY, LOAD_FAILED_WHAT, loadFailedMessage, type LoadFailedPage } from '../utils/loadFailure';

type LoadFailedProps = {
  page: LoadFailedPage;
  /** The server's own text, when it answered with an error. */
  reason?: string | null;
  onRetry: () => void;
};

/** "<what> could not be loaded. Check your internet and try again." with one Try again button (#1778). */
export function LoadFailed({ page, reason, onRetry }: LoadFailedProps) {
  return (
    <div role="alert">
      <EmptyState
        message={loadFailedMessage(LOAD_FAILED_WHAT[page], reason)}
        action={{ label: LOAD_FAILED_RETRY, onClick: onRetry }}
      />
    </div>
  );
}

/** The same message in its own panel, for a page that shows nothing else but its title (the first load failed). */
export function LoadFailedPanel(props: LoadFailedProps) {
  return (
    <section className="panel">
      <LoadFailed {...props} />
    </section>
  );
}
