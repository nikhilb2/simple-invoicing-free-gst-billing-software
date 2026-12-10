import { describe, expect, test } from 'vitest';
import { creditLineError } from './creditLineError.ts';

describe('creditLineError (issue 1089)', () => {
  test('a quantity above what is left to return (issue 1600)', () => {
    expect(creditLineError('quantity', '99', 10)).toBe('Only 10 left to return. Enter 10 or less.');
    expect(creditLineError('quantity', '3', 2)).toBe('Only 2 left to return. Enter 2 or less.');
    expect(creditLineError('quantity', '1', 0)).toBe('Only 0 left to return. Enter 0 or less.');
  });

  test('a quantity at and below what is left, including an empty field', () => {
    expect(creditLineError('quantity', '10', 10)).toBeNull();
    expect(creditLineError('quantity', '1', 10)).toBeNull();
    expect(creditLineError('quantity', '0', 10)).toBeNull();
    expect(creditLineError('quantity', '', 10)).toBeNull();
  });

  test('a discount above the billed line total, formatted as money', () => {
    const inr = (n: number) => `₹${n.toFixed(2)}`;
    expect(creditLineError('discount', '400', 350, inr)).toBe(
      'This line was billed ₹350.00. Enter ₹350.00 or less.',
    );
    expect(creditLineError('discount', '350', 350, inr)).toBeNull();
  });

  test('a negative value, of either kind', () => {
    expect(creditLineError('quantity', '-1', 10)).toBe('Enter 0 or more.');
    expect(creditLineError('discount', '-0.01', 350)).toBe('Enter 0 or more.');
  });

  test('fractions pass through the limit formatter', () => {
    expect(creditLineError('quantity', '2.6', 2.5)).toBe('Only 2.5 left to return. Enter 2.5 or less.');
  });

  test('a whole-number item refuses a fraction', () => {
    expect(creditLineError('quantity', '1.5', 10, String, { whole: true })).toBe('Use a whole number.');
    expect(creditLineError('quantity', '1', 10, String, { whole: true })).toBeNull();
  });

  test('the decimal count comes off the typed string, not the float', () => {
    // 1.2345 keeps its four decimals instead of rounding through the float;
    // trailing zeros count too, exactly as the server's Decimal sees them.
    expect(creditLineError('quantity', '1.2345', 10, String, { whole: true })).toBe('Use a whole number.');
    expect(creditLineError('quantity', '1.2345', 10, String, { maxDecimals: 3 })).toBe('Use up to 3 decimals.');
    expect(creditLineError('quantity', '1.234', 10, String, { maxDecimals: 3 })).toBeNull();
  });

  test('a decimal item caps its quantity at three decimals, a discount at two', () => {
    expect(creditLineError('quantity', '1.234', 10, String, { maxDecimals: 3 })).toBeNull();
    expect(creditLineError('quantity', '1.2345', 10, String, { maxDecimals: 3 })).toBe('Use up to 3 decimals.');
    expect(creditLineError('discount', '294.00', 350, String, { maxDecimals: 2 })).toBeNull();
    expect(creditLineError('discount', '294.005', 350, String, { maxDecimals: 2 })).toBe('Use up to 2 decimals.');
  });
});
