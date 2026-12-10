/**
 * The GSTR-1 filing page keeps its step and period in the address, so browser
 * Back, reload and a shared link all return to the same place (#1602):
 *   /gstr1?from=2026-11-01&to=2026-11-30&step=validate
 * No step means step 1 (Period). A wrong address is never an error: anything
 * that does not read cleanly falls back to step 1 and the default period.
 */
export type Gstr1Step = 'select-period' | 'validate' | 'summary';

export type Gstr1Params = {
  /** The period in the address, or null when it is missing or not usable. */
  period: { fromDate: string; toDate: string } | null;
  step: Gstr1Step;
};

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function isRealDate(value: string | null): value is string {
  if (!value || !ISO_DATE.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** Whether both calendar dates are real and the filing period is in chronological order. */
export function isUsableGstr1Period(period: { fromDate: string; toDate: string }): boolean {
  return isRealDate(period.fromDate) && isRealDate(period.toDate) && period.fromDate <= period.toDate;
}

export function readGstr1Params(search: string): Gstr1Params {
  const params = new URLSearchParams(search);
  const from = params.get('from');
  const to = params.get('to');
  if (!isRealDate(from) || !isRealDate(to) || from > to) {
    return { period: null, step: 'select-period' };
  }
  const step = params.get('step');
  return {
    period: { fromDate: from, toDate: to },
    step: step === 'validate' || step === 'summary' ? step : 'select-period',
  };
}

/** The query string (no leading "?") for a period and step. Dates that are not real dates are left out. */
export function writeGstr1Params(next: { fromDate: string; toDate: string; step?: Gstr1Step }): string {
  const params = new URLSearchParams();
  if (isRealDate(next.fromDate)) params.set('from', next.fromDate);
  if (isRealDate(next.toDate)) params.set('to', next.toDate);
  if (next.step && next.step !== 'select-period') params.set('step', next.step);
  return params.toString();
}
