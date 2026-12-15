import { useCallback, useRef, useState } from 'react';
import axios from 'axios';
import { getApiErrorMessage } from '../api/client';
import { INITIAL_LOAD, failureToasts, loadReducer, type LoadAction, type LoadState } from '../utils/loadStatus';

/** The server's own text when it answered with an error, or null when it did not answer. */
export function loadFailureReason(error: unknown): string | null {
  if (!axios.isAxiosError(error) || !error.response) return null;
  return getApiErrorMessage(error, '') || null;
}

/**
 * The load status of a page (see utils/loadStatus). `start`, `succeed` and `fail` are
 * stable; call them only for the request that is still current, so that a slow earlier
 * answer never overwrites a later one. `fail` returns the toast text, or null when the
 * failure shows no toast (the first load).
 */
export function useLoadStatus() {
  const [state, setState] = useState<LoadState>(INITIAL_LOAD);
  const latest = useRef(state);

  const apply = useCallback((action: LoadAction) => {
    latest.current = loadReducer(latest.current, action);
    setState(latest.current);
  }, []);

  const start = useCallback((keepRows = false) => apply({ type: 'start', keepRows }), [apply]);
  const succeed = useCallback(() => apply({ type: 'success' }), [apply]);
  const fail = useCallback(
    (error: unknown, fallback: string): string | null => {
      const toast = failureToasts(latest.current) ? getApiErrorMessage(error, fallback) : null;
      apply({ type: 'failure', reason: loadFailureReason(error) });
      return toast;
    },
    [apply],
  );

  return { state, start, succeed, fail };
}
