/**
 * Repeat a bill every month (#1225): the words and dates the composer, the
 * "Bills due to repeat" card and the Monthly chip show. Pure, so they can be
 * tested without a DOM.
 *
 * Dates are the server's ISO dates ("2026-12-01"), read as calendar dates: a due
 * label compares the server's repeat_next_date with the server's own India date,
 * never with the browser's clock.
 */

/** repeat_day 1-28 is that day of every month; 31 is the month's last day. */
export const REPEAT_LAST_DAY = 31;

export const REPEAT_LABEL = 'Repeat this bill every month';
export const REPEAT_HINT = 'Each month it shows under “Bills due to repeat” in Invoice Feed. You check it and tap Create. Nothing is made on its own.';
export const REPEAT_SERIAL_HINT = 'Not for bills with serial-numbered items. Each unit needs its own serial.';
export const REPEAT_UNTIL_HINT = 'Leave empty to keep repeating.';
export const REPEAT_UNTIL_ERROR = 'Pick a date after the bill date.';
export const CANCEL_STOPS_REPEAT = 'It also stops repeating every month.';
export const DUE_CARD_ID = 'bills-due-to-repeat';
export const DUE_CARD_NOTE = 'Check each bill and tap Create. Nothing is made on its own.';
/** Rows the card shows before "Show all N". */
export const DUE_CARD_LIMIT = 5;

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function parts(iso: string): { year: number; month: number; day: number } {
  const [year, month, day] = iso.slice(0, 10).split('-').map(Number);
  return { year, month, day };
}

/** 1st, 2nd, 3rd, 4th … 11th, 12th, 13th … 21st, 22nd, 23rd … 28th. */
export function ordinal(n: number): string {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  const suffix = teen ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th';
  return `${n}${suffix}`;
}

export type RepeatDayOption = { value: number; label: string };

/** "1st of every month" … "28th of every month", then "Last day of the month". */
export function repeatDayOptions(): RepeatDayOption[] {
  const days = Array.from({ length: 28 }, (_, index) => ({ value: index + 1, label: `${ordinal(index + 1)} of every month` }));
  return [...days, { value: REPEAT_LAST_DAY, label: 'Last day of the month' }];
}

/** The invoice date's day; a bill dated the 29th, 30th or 31st repeats on the month's last day. */
export function defaultRepeatDay(invoiceDate: string): number {
  const { day } = parts(invoiceDate);
  if (!day) return 1;
  return day >= 29 ? REPEAT_LAST_DAY : day;
}

/** "the 1st" or "the last day". */
export function repeatDayName(day: number): string {
  return day === REPEAT_LAST_DAY ? 'the last day' : `the ${ordinal(day)}`;
}

/** "every month on the 1st". */
export function everyMonthOn(day: number): string {
  return `every month on ${repeatDayName(day)}`;
}

/** "1 Dec". */
export function shortDate(iso: string): string {
  const { month, day } = parts(iso);
  return `${day} ${MONTHS[month - 1].slice(0, 3)}`;
}

/** "December": the month a due date bills for. */
export function billMonth(iso: string): string {
  return MONTHS[parts(iso).month - 1];
}

/** The closed "More options" row starts with this while the bill repeats. */
export function moreOptionsRepeatPrefix(day: number | null): string {
  return day === null ? '' : `Repeats on ${repeatDayName(day)} · `;
}

/** The Monthly chip's title and accessible name. */
export function repeatChipTitle(day: number, nextDate: string): string {
  return `Repeats ${everyMonthOn(day)}. Next: ${shortDate(nextDate)}.`;
}

export type DueLabel = { text: string; tone: 'today' | 'late' };

/** "Due today", or "Due since 1 Dec" for a bill whose day has passed. */
export function dueLabel(nextDate: string, asOfDate: string): DueLabel {
  return nextDate.slice(0, 10) >= asOfDate.slice(0, 10)
    ? { text: 'Due today', tone: 'today' }
    : { text: `Due since ${shortDate(nextDate)}`, tone: 'late' };
}

/** "December bill · copy of INV-2026-002 · ₹17,700.00 · every month on the 1st". */
export function dueRowLine(row: { nextDate: string; invoiceNumber: string | null; totalText: string; day: number }): string {
  return [
    `${billMonth(row.nextDate)} bill`,
    `copy of ${row.invoiceNumber ?? 'the last bill'}`,
    row.totalText,
    everyMonthOn(row.day),
  ].join(' · ');
}

export function dueCardHeading(count: number): string {
  return `Bills due to repeat (${count})`;
}

/** The composer's one-line link while bills are due. */
export function composerDueLink(count: number): string {
  return `${count} ${count === 1 ? 'bill' : 'bills'} due to repeat · Review →`;
}

export type RepeatSource = {
  id: number;
  number: string | null;
  customer: string;
  /** The due date this bill is for (the source's repeat_next_date). */
  dueDate: string;
};

/** The notice that stays at the top of the composer after Create bill. */
export function repeatNotice(source: RepeatSource, day: number): { title: string; before: string; action: string; after: string } {
  return {
    title: `${billMonth(source.dueDate)} bill for ${source.customer}`,
    before: `Copied from ${source.number ?? 'the last bill'} and dated today. Check it, then tap `,
    action: 'Create invoice',
    after: `. This new bill then repeats ${everyMonthOn(day)}.`,
  };
}

/** The 409 when another tab or login already made this month's bill. */
export function alreadyMadeMessage(sourceNumber: string | null): string {
  return `This month’s bill was already made from ${sourceNumber ?? 'this bill'}. Open Invoice Feed to see it.`;
}

/**
 * The repeat sentence added to the save toast: "Next repeat: 1 Jan.", or "This was
 * the last one." when a bill made from a series ended it. Empty when nothing to say.
 */
export function repeatSavedNote(nextDate: string | null | undefined, madeFromSeries: boolean, repeatAsked: boolean): string {
  if (nextDate) return `Next repeat: ${shortDate(nextDate)}.`;
  return madeFromSeries && repeatAsked ? 'This was the last one.' : '';
}

export function skippedToast(dueDate: string, customer: string, nextDate: string | null): string {
  const first = `Skipped ${billMonth(dueDate)} for ${customer}.`;
  return nextDate ? `${first} Next: ${shortDate(nextDate)}.` : `${first} That was the last one.`;
}

export function stoppedToast(number: string | null): string {
  return `Stopped. ${number ?? 'This bill'} won’t repeat.`;
}

export function stopDialogBody(customer: string): string {
  return `${customer} won’t show here again. Bills already made stay as they are.`;
}

/**
 * The stop date must not be before the bill. A bill made from a series is that
 * series' bill for its due date, so it is checked against the due date: a December
 * bill made on 2 Jan may still stop after 31 Dec (the server checks the same way).
 */
export function repeatUntilProblem(until: string, notBefore: string): string | null {
  return until && notBefore && until < notBefore ? REPEAT_UNTIL_ERROR : null;
}

/** Today's date in India as YYYY-MM-DD: a bill made from a series is dated by it. */
export function indiaToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

/**
 * Whether the composer shows the repeat control: sales invoices only, new or edited.
 * Quotations, proformas, purchases, payments and receipts never; nor a quotation or
 * challan conversion, which saves through its own endpoint. Credit notes and
 * delivery challans have pages of their own and no control at all.
 */
export function repeatControlShown(voucherType: string, converting: boolean): boolean {
  return voucherType === 'sales' && !converting;
}

/** The cancel dialog's text, plus a line when the bill carries a monthly repeat. */
export function withCancelRepeatLine(message: string, repeats: boolean): string {
  return repeats ? `${message} ${CANCEL_STOPS_REPEAT}` : message;
}

type ScrollWindow = Pick<Window, 'scrollTo' | 'requestAnimationFrame'>;

/**
 * Open the composer at the top once a "Create bill" copy has loaded, so the notice and
 * Customer are on the first screen. The page would otherwise keep the scroll position
 * of the Invoice Feed it came from (#1229 review; the app-wide fix is #1231). Scrolls
 * now and again after the next paint, in case the prefill moves focus.
 */
export function scrollComposerToTop(win: ScrollWindow | undefined = typeof window === 'undefined' ? undefined : window): void {
  if (!win) return;
  win.scrollTo(0, 0);
  win.requestAnimationFrame(() => win.scrollTo(0, 0));
}
