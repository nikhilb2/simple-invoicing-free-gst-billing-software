import { describe, expect, it } from 'vitest';
import { isFailedFilterLookup, reportLoadView } from './reportLoad';

const error = new Error('Network Error');

describe('Analytics report load: the three cases of issue 1778', () => {
  it('case 1, the first load fails: the message alone, with no toast', () => {
    expect(reportLoadView({ error, hasData: false, fetching: false, loadedBefore: false })).toEqual({
      loading: false,
      failed: true,
      firstLoadFailed: true,
      toasts: false,
    });
  });

  it('case 2, a filter or tab change fails: the message replaces the report, and the toast stays', () => {
    expect(reportLoadView({ error, hasData: false, fetching: false, loadedBefore: true })).toEqual({
      loading: false,
      failed: true,
      firstLoadFailed: false,
      toasts: true,
    });
  });

  it('case 3, a refresh fails with the report on screen: the report stays, only the toast shows', () => {
    expect(reportLoadView({ error, hasData: true, fetching: false, loadedBefore: true })).toEqual({
      loading: false,
      failed: false,
      firstLoadFailed: false,
      toasts: true,
    });
  });

  it('shows nothing when nothing failed', () => {
    expect(reportLoadView({ error: null, hasData: true, fetching: false, loadedBefore: true })).toEqual({
      loading: false,
      failed: false,
      firstLoadFailed: false,
      toasts: false,
    });
  });
});

describe('Try again after a failure', () => {
  it.each([false, true])('shows the loading state, not the old message, while it asks again (loaded before: %s)', (loadedBefore) => {
    const view = reportLoadView({ error, hasData: false, fetching: true, loadedBefore });
    expect(view.loading).toBe(true);
    expect(view.failed).toBe(false);
    expect(view.firstLoadFailed).toBe(false);
  });

  it('keeps a report that is on screen while it refreshes', () => {
    expect(reportLoadView({ error, hasData: true, fetching: true, loadedBefore: true }).loading).toBe(false);
  });
});

describe('Try again also asks for the filter lists that failed', () => {
  it('picks the failed customer and product lookups, and nothing else', () => {
    expect(isFailedFilterLookup(['ledgers', 'lookup'], 'error')).toBe(true);
    expect(isFailedFilterLookup(['products', 'lookup'], 'error')).toBe(true);
    expect(isFailedFilterLookup(['ledgers', 'lookup'], 'success')).toBe(false);
    expect(isFailedFilterLookup(['analytics', 'sales-by-month'], 'error')).toBe(false);
  });
});
