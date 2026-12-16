/**
 * Where a page's data load stands, and which of the three failure cases of #1778 a
 * failure is. Kept free of React so the decisions can be tested.
 *
 * - First load failed (`everLoaded` false): the page shows its title and the message
 *   only, and no toast, because one message is enough.
 * - A filter, period, search or page change failed (the old view was replaced by a
 *   load): the filters stay, the message replaces the list, and the toast stays.
 * - A background refresh of the same view failed (`start` with `keepRows` while rows
 *   were on screen): the rows and totals stay, and only the toast shows.
 */
import { LOAD_SAVED_NOT_REFRESHED } from './loadFailure';

export type LoadStatus = 'loading' | 'refreshing' | 'ok' | 'failed';

export type LoadState = {
  status: LoadStatus;
  /** Something from this page has loaded at least once. */
  everLoaded: boolean;
  /** The server's own words when it answered with an error; null when it did not answer. */
  reason: string | null;
};

export const INITIAL_LOAD: LoadState = { status: 'loading', everLoaded: false, reason: null };

export type LoadAction =
  | { type: 'start'; keepRows?: boolean }
  | { type: 'success' }
  | { type: 'failure'; reason: string | null };

export function loadReducer(state: LoadState, action: LoadAction): LoadState {
  switch (action.type) {
    case 'start':
      // Rows already on screen stay for a refresh; after a failure there are none to keep.
      return action.keepRows && state.status === 'ok'
        ? { ...state, status: 'refreshing' }
        : { ...state, status: 'loading', reason: null };
    case 'success':
      return { status: 'ok', everLoaded: true, reason: null };
    case 'failure':
      return state.status === 'refreshing'
        ? { ...state, status: 'ok' }
        : { ...state, status: 'failed', reason: action.reason };
    default:
      return state;
  }
}

/** Whether a failure of the load now running shows a toast: never for the first load. */
export function failureToasts(state: LoadState): boolean {
  return state.everLoaded;
}

/**
 * The toast text for a failure of the load now running, or null for none. A refresh that
 * follows a save that worked says so (`afterSave`); every other failure gives `connectionText`.
 */
export function failureToast(state: LoadState, afterSave: boolean, connectionText: string): string | null {
  if (!failureToasts(state)) return null;
  return afterSave && state.status === 'refreshing' ? LOAD_SAVED_NOT_REFRESHED : connectionText;
}

export function loadView(state: LoadState) {
  const failed = state.status === 'failed';
  return {
    /** The usual loading state shows, and the rows are hidden. */
    loading: state.status === 'loading',
    /** The message replaces the list and the totals. */
    failed,
    /** Case 1: only the title and the message. */
    firstLoadFailed: failed && !state.everLoaded,
    reason: state.reason,
  };
}
