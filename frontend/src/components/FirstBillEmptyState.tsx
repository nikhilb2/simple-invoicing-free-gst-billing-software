import EmptyState from './EmptyState';
import type { ComponentProps } from 'react';

export const FIRST_BILL_EMPTY = {
  title: 'No bills yet',
  line: 'Your first bill takes about a minute. Anything you already added, like customers and items, is saved.',
  button: 'Finish your first bill',
} as const;

/**
 * The empty list of a Sales page for a company with no bill at all (#1584):
 * the same words and one button back to the composer on every page. Callers
 * decide when it shows with `isFirstRun(useCompanyHasInvoice())`.
 */
export default function FirstBillEmptyState({ onFinish }: { onFinish: () => void }) {
  return (
    <EmptyState
      title={FIRST_BILL_EMPTY.title}
      message={FIRST_BILL_EMPTY.line}
      action={(
        <button type="button" className="button button--primary empty-state__cta" onClick={onFinish}>
          {FIRST_BILL_EMPTY.button}
        </button>
      )}
    />
  );
}

type EmptyOrFirstBillProps = ComponentProps<typeof EmptyState> & {
  /** `isFirstRun(useCompanyHasInvoice())`: unknown or failed lookups are false. */
  firstRun: boolean;
  onFinish: () => void;
};

/** The page's own empty state, or the shared first-bill block when the company has no bill. */
export function EmptyOrFirstBill({ firstRun, onFinish, ...own }: EmptyOrFirstBillProps) {
  return firstRun ? <FirstBillEmptyState onFinish={onFinish} /> : <EmptyState {...own} />;
}
