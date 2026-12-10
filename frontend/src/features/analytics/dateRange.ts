import { formatDate } from '../../utils/formatting';
import type { AnalyticsFilters } from './types';

/**
 * The message shown when From is after To, or null when the range is fine.
 * ISO dates (YYYY-MM-DD) compare correctly as text. A range like this has no
 * report, so the pages show this instead of asking the server for one.
 */
export function reversedRangeMessage(filters: Pick<AnalyticsFilters, 'fromDate' | 'toDate'>): string | null {
  const { fromDate, toDate } = filters;
  if (!fromDate || !toDate || fromDate <= toDate) return null;
  return `"From" date is after the "To" date. Pick a From date on or before ${formatDate(toDate)}.`;
}
