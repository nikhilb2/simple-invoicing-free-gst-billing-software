import { describe, expect, it } from 'vitest';
import {
  REPEAT_LAST_DAY,
  REPEAT_UNTIL_ERROR,
  alreadyMadeMessage,
  composerDueLink,
  defaultRepeatDay,
  dueCardHeading,
  dueLabel,
  dueRowLine,
  indiaToday,
  moreOptionsRepeatPrefix,
  ordinal,
  repeatChipTitle,
  repeatControlShown,
  repeatDayOptions,
  repeatNotice,
  repeatSavedNote,
  repeatUntilProblem,
  scrollComposerToTop,
  skippedToast,
  stopDialogBody,
  stoppedToast,
  withCancelRepeatLine,
} from './invoiceRepeat';

describe('the repeat day', () => {
  it.each([[1, '1st'], [2, '2nd'], [3, '3rd'], [4, '4th'], [11, '11th'], [12, '12th'], [13, '13th'], [21, '21st'], [22, '22nd'], [23, '23rd'], [28, '28th']])(
    'names %i as %s', (day, name) => {
      expect(ordinal(day)).toBe(name);
    },
  );

  it('offers the 1st to the 28th, then the last day of the month', () => {
    const options = repeatDayOptions();
    expect(options).toHaveLength(29);
    expect(options[0]).toEqual({ value: 1, label: '1st of every month' });
    expect(options[27]).toEqual({ value: 28, label: '28th of every month' });
    expect(options[28]).toEqual({ value: REPEAT_LAST_DAY, label: 'Last day of the month' });
  });

  it.each([['2026-11-01', 1], ['2026-11-28', 28], ['2026-11-29', REPEAT_LAST_DAY], ['2026-11-30', REPEAT_LAST_DAY], ['2026-12-31', REPEAT_LAST_DAY]])(
    'defaults a bill dated %s to day %i', (date, day) => {
      expect(defaultRepeatDay(date)).toBe(day);
    },
  );

  it('prefixes the closed More options row only while the bill repeats', () => {
    expect(moreOptionsRepeatPrefix(1)).toBe('Repeats on the 1st · ');
    expect(moreOptionsRepeatPrefix(REPEAT_LAST_DAY)).toBe('Repeats on the last day · ');
    expect(moreOptionsRepeatPrefix(null)).toBe('');
  });
});

describe('where the control shows', () => {
  it('shows on a new or edited sales invoice', () => {
    expect(repeatControlShown('sales', false)).toBe(true);
  });
  it.each(['quotation', 'proforma', 'purchase', 'payment', 'receipt'])('is hidden on a %s', (voucherType) => {
    expect(repeatControlShown(voucherType, false)).toBe(false);
  });
  it('is hidden while converting a quotation or challan', () => {
    expect(repeatControlShown('sales', true)).toBe(false);
  });
});

describe('the stop date', () => {
  it('must not be before the bill', () => {
    expect(repeatUntilProblem('2026-11-29', '2026-11-30')).toBe(REPEAT_UNTIL_ERROR);
    expect(REPEAT_UNTIL_ERROR).toBe('Pick a date after the bill date.');
  });
  it('may be the bill date, later, or empty', () => {
    expect(repeatUntilProblem('2026-11-30', '2026-11-30')).toBeNull();
    expect(repeatUntilProblem('2027-03-31', '2026-11-30')).toBeNull();
    expect(repeatUntilProblem('', '2026-11-30')).toBeNull();
  });
});

describe('the due card', () => {
  it('says Due today on the day, by the server date', () => {
    expect(dueLabel('2026-12-01', '2026-12-01')).toEqual({ text: 'Due today', tone: 'today' });
  });
  it('says Due since a missed day', () => {
    expect(dueLabel('2026-12-01', '2027-01-02')).toEqual({ text: 'Due since 1 Dec', tone: 'late' });
  });
  it('writes the second line with the month of the due date', () => {
    expect(dueRowLine({ nextDate: '2026-12-01', invoiceNumber: 'INV-2026-002', totalText: '₹17,700.00', day: 1 }))
      .toBe('December bill · copy of INV-2026-002 · ₹17,700.00 · every month on the 1st');
    expect(dueRowLine({ nextDate: '2027-02-28', invoiceNumber: 'INV-9', totalText: '₹1.00', day: REPEAT_LAST_DAY }))
      .toBe('February bill · copy of INV-9 · ₹1.00 · every month on the last day');
  });
  it('counts the bills in the heading and the composer link', () => {
    expect(dueCardHeading(2)).toBe('Bills due to repeat (2)');
    expect(composerDueLink(1)).toBe('1 bill due to repeat · Review →');
    expect(composerDueLink(2)).toBe('2 bills due to repeat · Review →');
  });
  it('says what Skip and Stop did', () => {
    expect(skippedToast('2026-12-01', 'Mehta Associates', '2027-01-01')).toBe('Skipped December for Mehta Associates. Next: 1 Jan.');
    expect(skippedToast('2026-12-01', 'Mehta Associates', null)).toBe('Skipped December for Mehta Associates. That was the last one.');
    expect(stoppedToast('INV-2026-002')).toBe('Stopped. INV-2026-002 won’t repeat.');
    expect(stopDialogBody('Mehta Associates')).toBe('Mehta Associates won’t show here again. Bills already made stay as they are.');
  });
});

describe('the composer', () => {
  it('writes the notice that stays after Create bill', () => {
    const notice = repeatNotice({ id: 2, number: 'INV-2026-002', customer: 'Mehta Associates', dueDate: '2026-12-01' }, 1);
    expect(notice.title).toBe('December bill for Mehta Associates');
    expect(`${notice.before}${notice.action}${notice.after}`).toBe(
      'Copied from INV-2026-002 and dated today. Check it, then tap Create invoice. This new bill then repeats every month on the 1st.',
    );
  });
  it('turns the notice into the 409 error', () => {
    expect(alreadyMadeMessage('INV-2026-002')).toBe('This month’s bill was already made from INV-2026-002. Open Invoice Feed to see it.');
  });
  it('adds the next date, or the last one, to the save toast', () => {
    expect(repeatSavedNote('2027-01-01', true, true)).toBe('Next repeat: 1 Jan.');
    expect(repeatSavedNote(null, true, true)).toBe('This was the last one.');
    expect(repeatSavedNote(null, false, false)).toBe('');
    expect(repeatSavedNote(null, true, false)).toBe('');
  });
  it('dates a repeat by India, not by the browser', () => {
    // 20:00 UTC on 30 Nov is 01:30 on 1 Dec in India.
    expect(indiaToday(new Date('2026-11-30T20:00:00Z'))).toBe('2026-12-01');
  });
});

describe('the chip and the cancel dialog', () => {
  it('titles the Monthly chip with the day and the next date', () => {
    expect(repeatChipTitle(1, '2027-01-01')).toBe('Repeats every month on the 1st. Next: 1 Jan.');
  });
  it('adds a line to the cancel dialog of a bill that repeats', () => {
    expect(withCancelRepeatLine('Cancel INV-1?', true)).toBe('Cancel INV-1? It also stops repeating every month.');
    expect(withCancelRepeatLine('Cancel INV-1?', false)).toBe('Cancel INV-1?');
  });
});

describe('scrollComposerToTop', () => {
  it('scrolls to the top now and again after the next paint', () => {
    const calls: Array<[number, number]> = [];
    const frames: Array<() => void> = [];
    const win = {
      scrollTo: ((x: number, y: number) => { calls.push([x, y]); }) as Window['scrollTo'],
      requestAnimationFrame: ((cb: FrameRequestCallback) => { frames.push(() => cb(0)); return 1; }) as Window['requestAnimationFrame'],
    };
    scrollComposerToTop(win);
    expect(calls).toEqual([[0, 0]]);
    frames.forEach((run) => run());
    expect(calls).toEqual([[0, 0], [0, 0]]);
  });

  it('does nothing without a window', () => {
    expect(() => scrollComposerToTop(undefined)).not.toThrow();
  });
});
