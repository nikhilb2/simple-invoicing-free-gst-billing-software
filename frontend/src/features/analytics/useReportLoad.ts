import { createContext, useCallback, useContext, useEffect, useState, type MutableRefObject } from 'react';
import { useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { getApiErrorMessage } from '../../api/client';
import { loadFailureReason } from '../../hooks/useLoadStatus';
import { isFailedFilterLookup, reportLoadView } from './reportLoad';

/** What the Analytics page shares with the report tab it shows (#1778). */
export type AnalyticsLoad = {
  /** Some report has loaded before: a failure after that is a change or a refresh, not the first load. */
  loadedOnce: MutableRefObject<boolean>;
  /** Tells the page the first load failed, so it shows only the title and the message. */
  setFirstLoadFailed: (failed: boolean) => void;
};

export const AnalyticsLoadContext = createContext<AnalyticsLoad>({
  loadedOnce: { current: false },
  setFirstLoadFailed: () => {},
});

/**
 * The load state of one report request. `loading` is the first load, a filter change with
 * nothing kept on screen, and Try again after a failure. `failed` replaces the report with the message;
 * `toast` is the text for the toast (none for the first load); `retry` repeats the report
 * and any customer or product list of the filters that failed with it. A page that is not
 * under the Analytics page keeps its own `own` link.
 */
export function useReportLoad(query: UseQueryResult<unknown>, fallback: string, own?: AnalyticsLoad) {
  const inherited = useContext(AnalyticsLoadContext);
  const load = own ?? inherited;
  const queryClient = useQueryClient();
  const hasData = Boolean(query.data);
  const view = reportLoadView({
    error: query.error,
    hasData,
    fetching: query.isFetching,
    loadedBefore: load.loadedOnce.current,
  });

  const loaded = hasData && !query.isPlaceholderData;
  useEffect(() => {
    if (loaded) load.loadedOnce.current = true;
  }, [loaded, load]);

  const { firstLoadFailed } = view;
  const { setFirstLoadFailed } = load;
  useEffect(() => {
    setFirstLoadFailed(firstLoadFailed);
    return () => setFirstLoadFailed(false);
  }, [firstLoadFailed, setFirstLoadFailed]);

  const [toast, setToast] = useState('');
  const { error, errorUpdatedAt } = query;
  useEffect(() => {
    if (error && load.loadedOnce.current) setToast(getApiErrorMessage(error, fallback));
    // A new answer is a new toast, even with the same text.
  }, [error, errorUpdatedAt, fallback, load]);

  const { refetch } = query;
  const retry = useCallback(() => {
    setToast('');
    void refetch();
    void queryClient.refetchQueries({ predicate: (q) => isFailedFilterLookup(q.queryKey, q.state.status) });
  }, [refetch, queryClient]);

  return {
    loading: view.loading,
    failed: view.failed,
    reason: loadFailureReason(query.error),
    toast: view.toasts ? toast : '',
    clearToast: () => setToast(''),
    retry,
  };
}
