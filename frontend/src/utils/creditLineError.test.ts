import { describe, expect, test } from 'vitest';
import { creditLineError } from './creditLineError.ts';

describe('creditLineError (issue 1089)', () => {
  test('a quantity above what was sold', () => {
    expect(creditLineError('quantity', 99, 10)).toBe('You sold 10. Enter 10 or less.');
  });

  test('a quantity at and below what was sold', () => {
    expect(creditLineError('quantity', 10, 10)).toBeNull();
    expect(creditLineError('quantity', 1, 10)).toBeNull();
    expect(creditLineError('quantity', 0, 10)).toBeNull();
  });

  test('a discount above the billed line total, formatted as money', () => {
    const inr = (n: number) => `₹${n.toFixed(2)}`;
    expect(creditLineError('discount', 400, 350, inr)).toBe(
      'This line was billed ₹350.00. Enter ₹350.00 or less.',
    );
    expect(creditLineError('discount', 350, 350, inr)).toBeNull();
  });

  test('a negative value, of either kind', () => {
    expect(creditLineError('quantity', -1, 10)).toBe('Enter 0 or more.');
    expect(creditLineError('discount', -0.01, 350)).toBe('Enter 0 or more.');
  });

  test('fractions pass through the limit formatter', () => {
    expect(creditLineError('quantity', 2.6, 2.5)).toBe('You sold 2.5. Enter 2.5 or less.');
  });
});
