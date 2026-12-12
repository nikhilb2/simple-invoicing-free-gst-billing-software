import EmptyState from './EmptyState';

export const COMPANY_LOADING_TEXT = 'Loading company profile...';

export const COMPANY_LOAD_FAILED = {
  title: "We couldn't load your business details.",
  line: 'Check your internet and try again.',
  button: 'Try again',
} as const;

/**
 * "Loading company profile...", and what replaces it after 10 s or a failed
 * request (#1733): the same `.empty-state` box, no error text or status code,
 * and a 44px Try again that fetches again.
 */
export default function CompanyProfileLoading({ failed, onRetry }: { failed: boolean; onRetry: () => void }) {
  if (!failed) return <div className="empty-state">{COMPANY_LOADING_TEXT}</div>;
  return (
    <EmptyState
      title={COMPANY_LOAD_FAILED.title}
      message={COMPANY_LOAD_FAILED.line}
      action={(
        <button type="button" className="button button--primary empty-state__cta" onClick={onRetry}>
          {COMPANY_LOAD_FAILED.button}
        </button>
      )}
    />
  );
}
