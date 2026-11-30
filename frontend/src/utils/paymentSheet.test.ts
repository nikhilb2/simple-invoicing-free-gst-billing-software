import { afterEach, describe, expect, test, vi } from 'vitest';
import {
  PAYMENT_MODES,
  amountError,
  amountHint,
  overpaymentSentence,
  parseAmount,
  paymentDateLabel,
  paymentReceivedMessage,
  readLastPaymentBank,
  readLastPaymentMode,
  rememberPaymentBank,
  rememberPaymentMode,
  roundMoney,
  stillDueAfter,
  stillDueSentence,
} from './paymentSheet';

describe('the live "still due" line (#1170)', () => {
  test('a full payment leaves nothing due', () => {
    expect(stillDueSentence(stillDueAfter(613, 613))).toBe('After this, nothing is due on this bill.');
  });

  test('a part payment says what is still due', () => {
    expect(stillDueSentence(stillDueAfter(613, 500))).toBe('After this, ₹113.00 is still due on this bill.');
  });

  test('TDS on the bill counts towards what is settled', () => {
    expect(stillDueAfter(1000, 900, 100)).toBe(0);
    expect(stillDueAfter(1000, 800, 100)).toBe(100);
  });

  test('more than the bill never shows a negative due', () => {
    expect(stillDueAfter(613, 5000)).toBe(0);
  });

  test('paise rounding does not leave a stray 0.01', () => {
    expect(stillDueAfter(100.1, 100.09999999)).toBe(0);
  });
});

describe('the amount hint and the advance warning', () => {
  test('the hint is plain while the amount is the full due, with the figure otherwise', () => {
    expect(amountHint(613, 613)).toBe('Full amount due on this bill.');
    expect(amountHint(500, 613)).toBe('Full amount due on this bill is ₹613.00.');
  });

  test('more than the bill is an amber sentence, not an error', () => {
    expect(overpaymentSentence(5000, 613, 'Demo Traders')).toBe(
      'That is ₹4,387.00 more than this bill. The extra stays with Demo Traders as advance.',
    );
    expect(overpaymentSentence(613, 613, 'Demo Traders')).toBeNull();
    expect(overpaymentSentence(500, 613, 'Demo Traders')).toBeNull();
  });

  test('an empty or zero amount is the field error', () => {
    expect(amountError(parseAmount(''))).toBe('Enter the amount received.');
    expect(amountError(parseAmount('0'))).toBe('Enter the amount received.');
    expect(amountError(parseAmount('1,113.50'))).toBeNull();
    expect(parseAmount('1,113.50')).toBe(1113.5);
  });
});

describe('the success toast', () => {
  test('names the amount and what is still due', () => {
    expect(paymentReceivedMessage(500, 'Demo Traders', 'INV-2026-012', 613)).toBe(
      '₹500.00 received from Demo Traders. ₹613.00 still due on INV-2026-012.',
    );
  });

  test('says the bill is paid when nothing is left', () => {
    expect(paymentReceivedMessage(613, 'Demo Traders', 'INV-2026-012', 0)).toBe(
      '₹613.00 received from Demo Traders. INV-2026-012 is paid.',
    );
  });
});

describe('the date line', () => {
  const now = new Date(2026, 10, 28, 18, 23);
  test('today, yesterday, and other days', () => {
    expect(paymentDateLabel('2026-11-28T18:23', now)).toBe('Today, 28 Nov');
    expect(paymentDateLabel('2026-11-27T09:00', now)).toBe('Yesterday, 27 Nov');
    expect(paymentDateLabel('2026-10-02T09:00', now)).toBe('2 Oct');
    expect(paymentDateLabel('2025-03-31T09:00', now)).toBe('31 Mar 2025');
  });
});

describe('the last-used mode', () => {
  afterEach(() => vi.unstubAllGlobals());

  test('chips are Cash, UPI, Bank transfer, Cheque and save the existing mode values', () => {
    expect(PAYMENT_MODES.map((m) => m.label)).toEqual(['Cash', 'UPI', 'Bank transfer', 'Cheque']);
    expect(PAYMENT_MODES.map((m) => m.value)).toEqual(['cash', 'upi', 'bank', 'cheque']);
  });

  test('is remembered per company and falls back to Cash', () => {
    const store: Record<string, string> = {};
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store[key] ?? null,
      setItem: (key: string, value: string) => { store[key] = value; },
    });
    expect(readLastPaymentMode('7')).toBe('cash');
    rememberPaymentMode('7', 'upi');
    expect(readLastPaymentMode('7')).toBe('upi');
    expect(readLastPaymentMode('8')).toBe('cash');
    rememberPaymentMode('7', 'bitcoin');
    expect(readLastPaymentMode('7')).toBe('upi');
    store['payment_last_mode:7'] = 'garbage';
    expect(readLastPaymentMode('7')).toBe('cash');
  });

  test('blocked storage means Cash, not a crash', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => { throw new Error('blocked'); },
      setItem: () => { throw new Error('blocked'); },
    });
    expect(readLastPaymentMode('7')).toBe('cash');
    expect(() => rememberPaymentMode('7', 'upi')).not.toThrow();
  });
});

describe('amounts with more than 2 decimals', () => {
  test('round half up to paise without float errors', () => {
    expect(roundMoney(100.456)).toBe(100.46);
    expect(roundMoney(1.005)).toBe(1.01);
    expect(roundMoney(100.454)).toBe(100.45);
    expect(roundMoney(613)).toBe(613);
  });

  test('what is typed is read as the rounded amount, and the lines use it', () => {
    expect(parseAmount('100.456')).toBe(100.46);
    expect(parseAmount('1,113.505')).toBe(1113.51);
    expect(stillDueAfter(200, parseAmount('100.456'))).toBe(99.54);
    expect(overpaymentSentence(parseAmount('613.004'), 613, 'Demo Traders')).toBeNull();
    expect(overpaymentSentence(parseAmount('613.006'), 613, 'Demo Traders')).toContain('₹0.01 more');
  });
});

describe('the last-used bank account', () => {
  afterEach(() => vi.unstubAllGlobals());

  test('is remembered per company and is null when nothing sensible is stored', () => {
    const store: Record<string, string> = {};
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store[key] ?? null,
      setItem: (key: string, value: string) => { store[key] = value; },
    });
    expect(readLastPaymentBank('7')).toBeNull();
    rememberPaymentBank('7', 12);
    expect(readLastPaymentBank('7')).toBe(12);
    expect(readLastPaymentBank('8')).toBeNull();
    rememberPaymentBank('7', null);
    expect(readLastPaymentBank('7')).toBe(12);
    store['payment_last_bank:7'] = 'garbage';
    expect(readLastPaymentBank('7')).toBeNull();
  });

  test('blocked storage is not a crash', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => { throw new Error('blocked'); },
      setItem: () => { throw new Error('blocked'); },
    });
    expect(readLastPaymentBank('7')).toBeNull();
    expect(() => rememberPaymentBank('7', 3)).not.toThrow();
  });
});
