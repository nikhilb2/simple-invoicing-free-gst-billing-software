import type { FinancialYear } from '../api/financialYears';

export function fyName(label: string): string {
  return label.trim().toUpperCase().startsWith('FY') ? label : `FY ${label}`;
}

/** The April-to-March year a date falls in, e.g. "2027-28" for 2027-04-01. Same rule as the API. */
export function indianFyLabel(isoDate: string): string {
  const year = Number(isoDate.slice(0, 4));
  const month = Number(isoDate.slice(5, 7));
  const startYear = month >= 4 ? year : year - 1;
  return `${startYear}-${String(startYear + 1).slice(-2)}`;
}

export type FYDateNote = {
  text: string;
  /** Set for an admin when the date is after the last year: the starting year to offer (#1709). */
  startYear: number | null;
};

/**
 * The warning to show under a date field before saving, or null for none.
 * - the company has no financial years: nothing (documents are numbered without a year);
 * - the date is after the last year: that year isn't started yet (same text as the API's
 *   first sentence). Admins get a Start button, others are told to ask an admin. It never
 *   suggests an older date: that would put an April sale in March's return (#1709);
 * - the date is before the first year, or in a gap: the API will refuse it, so say so,
 *   and offer a date in the year the user works in;
 * - another year contains the date but it is not the active one: `outsideActiveText`.
 */
export function fyDateWarning(
  date: string,
  fyList: FinancialYear[],
  activeFY: FinancialYear | null,
  outsideActiveText: (activeLabel: string) => string,
  isAdmin = false,
): FYDateNote | null {
  const day = date.slice(0, 10);
  if (day === '' || fyList.length === 0) return null;
  if (!fyList.some((fy) => day >= fy.start_date && day <= fy.end_date)) {
    const label = indianFyLabel(day);
    const lastEnd = fyList.reduce((max, fy) => (fy.end_date > max ? fy.end_date : max), fyList[0].end_date);
    if (day > lastEnd) {
      return isAdmin
        ? { text: `${fyName(label)} isn't started yet. Start it to bill this date.`, startYear: Number(label.slice(0, 4)) }
        : { text: `${fyName(label)} isn't started yet. Ask your admin to start ${fyName(label)}.`, startYear: null };
    }
    const latest = [...fyList].sort((a, b) => b.start_date.localeCompare(a.start_date))[0];
    const suggested = activeFY ?? fyList.find((fy) => fy.is_active) ?? latest;
    return {
      text:
        `This date is in ${fyName(label)}, which isn't set up yet. ` +
        `An admin can add it from the side menu (Financial Year → + New FY). ` +
        `Or pick a date in ${fyName(suggested.label)}.`,
      startYear: null,
    };
  }
  if (activeFY !== null && (day < activeFY.start_date || day > activeFY.end_date)) {
    return { text: outsideActiveText(activeFY.label), startYear: null };
  }
  return null;
}
