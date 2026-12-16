import { describe, expect, it } from 'vitest';
import { INITIAL_LOAD, failureToast, failureToasts, loadReducer, loadView, type LoadState } from './loadStatus';
import { LOAD_FAILED_WHAT, LOAD_SAVED_NOT_REFRESHED, loadFailedMessage } from './loadFailure';

const run = (actions: Parameters<typeof loadReducer>[1][], from: LoadState = INITIAL_LOAD) =>
  actions.reduce(loadReducer, from);

describe('load status: case 1, the first load fails (issue 1778)', () => {
  it('shows only the message, with no toast', () => {
    expect(failureToasts(INITIAL_LOAD)).toBe(false);
    const state = run([{ type: 'failure', reason: null }]);
    expect(loadView(state)).toMatchObject({ failed: true, firstLoadFailed: true, loading: false });
  });

  it('is still the first load after Try again fails again, and shows the usual loading state meanwhile', () => {
    const failed = run([{ type: 'failure', reason: null }]);
    const retrying = run([{ type: 'start' }], failed);
    expect(loadView(retrying)).toMatchObject({ loading: true, failed: false });
    expect(failureToasts(retrying)).toBe(false);
    expect(loadView(run([{ type: 'failure', reason: null }], retrying)).firstLoadFailed).toBe(true);
  });

  it('Try again that works shows the page', () => {
    const state = run([{ type: 'failure', reason: null }, { type: 'start' }, { type: 'success' }]);
    expect(loadView(state)).toMatchObject({ loading: false, failed: false, firstLoadFailed: false });
  });
});

describe('load status: case 2, a filter, period, search or page change fails', () => {
  const loaded = run([{ type: 'success' }]);

  it('replaces the list with the message, keeps the filters and toasts', () => {
    const changing = run([{ type: 'start' }], loaded);
    expect(loadView(changing).loading).toBe(true);
    expect(failureToasts(changing)).toBe(true);
    const state = run([{ type: 'failure', reason: null }], changing);
    expect(loadView(state)).toMatchObject({ failed: true, firstLoadFailed: false });
  });

  it('a change that follows a refresh-that-keeps-rows still shows the message when it fails', () => {
    const state = run([{ type: 'start', keepRows: true }, { type: 'start' }, { type: 'failure', reason: null }], loaded);
    expect(loadView(state)).toMatchObject({ failed: true, firstLoadFailed: false });
  });

  it('after a failed change, Try again that fails again keeps the toast', () => {
    const failed = run([{ type: 'start' }, { type: 'failure', reason: null }], loaded);
    const retrying = run([{ type: 'start', keepRows: true }], failed);
    // There are no rows to keep after a failure, so it is a plain load.
    expect(loadView(retrying).loading).toBe(true);
    expect(failureToasts(retrying)).toBe(true);
  });
});

describe('load status: case 3, a background refresh of the same view fails', () => {
  const loaded = run([{ type: 'success' }]);

  it('keeps the rows and totals on screen and toasts', () => {
    const refreshing = run([{ type: 'start', keepRows: true }], loaded);
    expect(refreshing.status).toBe('refreshing');
    // Not "loading": the rows are not swapped for the loading state.
    expect(loadView(refreshing)).toMatchObject({ loading: false, failed: false });
    expect(failureToasts(refreshing)).toBe(true);
    const state = run([{ type: 'failure', reason: null }], refreshing);
    expect(loadView(state)).toMatchObject({ loading: false, failed: false, firstLoadFailed: false });
    expect(state.everLoaded).toBe(true);
  });

  it('a refresh needs rows: before the first load it is a plain load', () => {
    expect(run([{ type: 'start', keepRows: true }]).status).toBe('loading');
  });
});

describe('load status: the server answered with its own error', () => {
  it('carries the reason to the message, and clears it on the next try', () => {
    const state = run([{ type: 'failure', reason: 'You do not have permission to view dues' }]);
    expect(loadView(state).reason).toBe('You do not have permission to view dues');
    expect(loadView(run([{ type: 'start' }], state)).reason).toBeNull();
  });
});

describe('loadFailedMessage', () => {
  it('says what could not be loaded, and to check the internet when nothing answered', () => {
    expect(loadFailedMessage(LOAD_FAILED_WHAT.dues)).toBe('Your dues could not be loaded. Check your internet and try again.');
    expect(loadFailedMessage(LOAD_FAILED_WHAT.dashboard, null)).toBe('Your dashboard could not be loaded. Check your internet and try again.');
    expect(loadFailedMessage(LOAD_FAILED_WHAT.ledgers)).toBe('Your customers and suppliers could not be loaded. Check your internet and try again.');
    expect(loadFailedMessage(LOAD_FAILED_WHAT.creditNotes)).toBe('Your credit notes could not be loaded. Check your internet and try again.');
  });

  it("puts the server's text in place of the second sentence", () => {
    expect(loadFailedMessage(LOAD_FAILED_WHAT.dues, 'You do not have permission to view dues.')).toBe(
      'Your dues could not be loaded. You do not have permission to view dues.',
    );
    expect(loadFailedMessage(LOAD_FAILED_WHAT.dues, 'Not allowed')).toBe('Your dues could not be loaded. Not allowed.');
    expect(loadFailedMessage(LOAD_FAILED_WHAT.dues, '  ')).toContain('Check your internet and try again.');
  });
});

describe('the toast of a refresh after a save that worked', () => {
  const loaded = run([{ type: 'success' }]);
  const refreshing = run([{ type: 'start', keepRows: true }], loaded);
  const connection = 'Unable to load dues';

  it('says the change is saved when only the refresh fails', () => {
    expect(LOAD_SAVED_NOT_REFRESHED).toBe('Saved, but the list could not be refreshed. Reload the page to see the change.');
    expect(failureToast(refreshing, true, connection)).toBe(LOAD_SAVED_NOT_REFRESHED);
  });

  it('keeps the connection text for any other failure', () => {
    expect(failureToast(refreshing, false, connection)).toBe(connection);
    // A filter change after the save is a plain load, not the refresh of the save.
    const changed = run([{ type: 'start', keepRows: false }], loaded);
    expect(failureToast(changed, true, connection)).toBe(connection);
  });

  it('gives no toast for the first load, saved or not', () => {
    expect(failureToast(INITIAL_LOAD, true, connection)).toBeNull();
    expect(failureToast(INITIAL_LOAD, false, connection)).toBeNull();
  });
});
