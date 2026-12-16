/**
 * Which of the three failure cases of #1778 an Analytics report request is in. Kept free of
 * React so the decisions can be tested.
 */
export type ReportLoadInput = {
  /** The request's error, if its last answer failed. */
  error: unknown;
  /** Report data for this view is on screen (not data kept from the previous filters). */
  hasData: boolean;
  /** A request is under way: the first one, or a repeat after a failure. */
  fetching: boolean;
  /** Some Analytics report has loaded before in this visit. */
  loadedBefore: boolean;
};

export function reportLoadView({ error, hasData, fetching, loadedBefore }: ReportLoadInput) {
  const errored = Boolean(error);
  // Case 3, a refresh of the same view: the report is kept, only the toast shows.
  const failed = errored && !hasData && !fetching;
  return {
    /** Nothing to show yet. The query keeps its old error during Try again, so that counts too. */
    loading: fetching && !hasData,
    /** The message replaces the report. */
    failed,
    /** Case 1: only the title and the message. */
    firstLoadFailed: failed && !loadedBefore,
    /** The first load needs no toast; a filter change or a refresh does. */
    toasts: errored && loadedBefore,
  };
}

/** The lookups the filters read (customers and products): Try again asks for them again too. */
export function isFailedFilterLookup(queryKey: readonly unknown[], status: string): boolean {
  return status === 'error' && queryKey[1] === 'lookup' && (queryKey[0] === 'ledgers' || queryKey[0] === 'products');
}
