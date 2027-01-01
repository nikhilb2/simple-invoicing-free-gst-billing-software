import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BOM_SUCCESS_MESSAGE_MS,
  bomError,
  bomSuccess,
  clearBomMessage,
  scheduleBomSuccessClear,
  type BomMessage,
} from './bomMessage';

describe('the parts editor message', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows only the duplicate error after a success, never both', () => {
    let message: BomMessage = clearBomMessage();
    message = bomSuccess('Part added.');
    expect(message).toEqual({ kind: 'success', text: 'Part added.' });
    // The next attempt clears first, then sets its own message.
    message = clearBomMessage();
    message = bomError('Chilli Powder is already a part. Change its qty in the list.');
    expect(message).toEqual({
      kind: 'error',
      text: 'Chilli Powder is already a part. Change its qty in the list.',
    });
  });

  it('clears a success message after about four seconds', () => {
    vi.useFakeTimers();
    const clear = vi.fn();
    const timer = scheduleBomSuccessClear(bomSuccess('Part added.'), clear);
    expect(timer).not.toBeNull();
    vi.advanceTimersByTime(BOM_SUCCESS_MESSAGE_MS - 1);
    expect(clear).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(clear).toHaveBeenCalledTimes(1);
  });

  it('does not auto-clear an error, and a cancelled timer never fires', () => {
    vi.useFakeTimers();
    const clear = vi.fn();
    expect(scheduleBomSuccessClear(bomError('Chilli Powder is already a part.'), clear)).toBeNull();
    const timer = scheduleBomSuccessClear(bomSuccess('Quantity updated.'), clear);
    if (timer) clearTimeout(timer);
    vi.advanceTimersByTime(BOM_SUCCESS_MESSAGE_MS * 2);
    expect(clear).not.toHaveBeenCalled();
  });
});
