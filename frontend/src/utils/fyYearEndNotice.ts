import type { FinancialYear } from '../api/financialYears';
import { indianFyLabel } from './fyDateWarning';

/**
 * The dashboard box about the next financial year (#1709). States follow the issue's table:
 * - A (admin) / B (staff, manager): 15–31 March and no year holds 1 April yet;
 * - C: no year holds today and today is after the latest year: bills dated today are refused;
 * - D: the year holding today exists, isn't active, and the active one has ended. Admins can
 *   switch to it; staff and managers are told to ask an admin.
 */
export type FYNoticeState = 'A' | 'B' | 'C' | 'D';

export type FYYearEndNoticeData = {
  state: FYNoticeState;
  /** The year the box is about, e.g. "2027-28". */
  label: string;
  /** Its starting year, which the New Financial Year dialog starts with. */
  startYear: number;
  title: string;
  body: string;
  /** The primary button, or null when this user can't act. */
  action: { kind: 'start' | 'switch'; text: string; fyId?: number } | null;
  /** "Remind me tomorrow": never while bills are being refused (C). */
  dismissible: boolean;
};

const fyName = (label: string) => `FY ${label}`;

/** Where the next year's warning starts, as MM-DD of the March before it. */
const WARN_FROM = '03-15';

/**
 * `today` is YYYY-MM-DD. Null when there is nothing to say, including for a company
 * with no financial years at all (it numbers without a year, as in `fyDateWarning`).
 */
export function fyYearEndNotice(
  today: string,
  fyList: FinancialYear[],
  activeFY: FinancialYear | null,
  isAdmin: boolean,
): FYYearEndNoticeData | null {
  const day = today.slice(0, 10);
  if (day === '' || fyList.length === 0) return null;
  const holds = (fy: FinancialYear, d: string) => d >= fy.start_date && d <= fy.end_date;
  const covering = fyList.find((fy) => holds(fy, day)) ?? null;
  const lastEnd = fyList.reduce((max, fy) => (fy.end_date > max ? fy.end_date : max), fyList[0].end_date);

  if (covering === null && day > lastEnd) {
    const label = indianFyLabel(day);
    return {
      state: 'C',
      label,
      startYear: Number(label.slice(0, 4)),
      title: `${fyName(label)} isn't started yet`,
      body: isAdmin
        ? 'Bills dated today can\'t be saved until it is. Start it to carry on billing.'
        : `Bills dated today can't be saved until an admin starts it. Ask your admin to start ${fyName(label)}.`,
      action: isAdmin ? { kind: 'start', text: `Start ${fyName(label)}` } : null,
      dismissible: false,
    };
  }

  if (covering !== null && !covering.is_active && activeFY !== null && activeFY.end_date < day) {
    const label = indianFyLabel(covering.start_date);
    // Only an admin can switch the year, so staff and managers are told to ask one.
    if (!isAdmin) {
      return {
        state: 'D',
        label,
        startYear: Number(label.slice(0, 4)),
        title: `${fyName(label)} is ready. Ask your admin to switch to it`,
        body: 'Until then, bills dated 1 April or later show a warning. Only an admin can switch the year.',
        action: null,
        dismissible: true,
      };
    }
    return {
      state: 'D',
      label,
      startYear: Number(label.slice(0, 4)),
      title: `${fyName(label)} is ready. Switch to it now`,
      body: 'New bills are dated 1 April or later. Reports and numbering follow the year you switch to.',
      action: { kind: 'switch', text: `Switch to ${fyName(label)}`, fyId: covering.id },
      dismissible: true,
    };
  }

  const monthDay = day.slice(5);
  if (monthDay >= WARN_FROM && monthDay <= '03-31') {
    const nextStart = `${day.slice(0, 4)}-04-01`;
    if (fyList.some((fy) => holds(fy, nextStart))) return null;
    const label = indianFyLabel(nextStart);
    return isAdmin
      ? {
          state: 'A',
          label,
          startYear: Number(label.slice(0, 4)),
          title: `Start ${fyName(label)} before 1 April`,
          body: 'From 1 April, new bills need the new financial year. Start it now so billing carries on without a break.',
          action: { kind: 'start', text: `Start ${fyName(label)}` },
          dismissible: true,
        }
      : {
          state: 'B',
          label,
          startYear: Number(label.slice(0, 4)),
          title: `Ask your admin to start ${fyName(label)} before 1 April`,
          body: 'From 1 April, new bills need the new financial year. Only an admin can start it.',
          action: null,
          dismissible: true,
        };
  }
  return null;
}

/** localStorage key for "Remind me tomorrow", per company, state and year. */
export function fyNoticeDismissKey(companyId: string | null, notice: Pick<FYYearEndNoticeData, 'state' | 'label'>): string {
  return `fy-notice-dismissed:${companyId ?? 'none'}:${notice.state}:${notice.label}`;
}

/** Dismissed today. localStorage can be missing or throw (privacy modes): then it shows. */
export function readFYNoticeDismissed(
  companyId: string | null,
  notice: Pick<FYYearEndNoticeData, 'state' | 'label'>,
  today: string,
): boolean {
  try {
    return localStorage.getItem(fyNoticeDismissKey(companyId, notice)) === today;
  } catch {
    return false;
  }
}

export function writeFYNoticeDismissed(
  companyId: string | null,
  notice: Pick<FYYearEndNoticeData, 'state' | 'label'>,
  today: string,
): void {
  try {
    localStorage.setItem(fyNoticeDismissKey(companyId, notice), today);
  } catch {
    /* ignore */
  }
}
