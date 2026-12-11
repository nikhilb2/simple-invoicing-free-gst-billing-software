/**
 * The inline error for a credit-note line whose credited quantity or discount
 * is out of range, or whose shape the field does not take (#1089).
 *
 * The browser's number validation only pops a bubble that fades away, so the
 * lines validate by hand: the error shows under the row on blur and on submit,
 * and the preview total leaves the line out until it is fixed. `limitText`
 * formats the limit the way the app writes it (a whole quantity as typed, a
 * money amount through the currency formatter).
 *
 * The value arrives as the typed string, not a float: the decimal count is
 * read off the string, so "1.2345" keeps its four decimals instead of turning
 * into 1.23449999999999993. `shape` says what the line takes: a whole-quantity
 * item ("Use a whole number.") and the most decimals a quantity or a discount
 * may carry ("Use up to 3 decimals.").
 */
export type CreditLineErrorKind = 'quantity' | 'discount';

/** How many decimals the typed string carries, read off the string itself. */
function decimalPlaces(typed: string): number {
  const match = /^-?\d+\.(\d+)$/.exec(typed.trim());
  return match ? match[1].length : 0;
}

export function creditLineError(
  kind: CreditLineErrorKind,
  typed: string,
  limit: number,
  limitText: (limit: number) => string = String,
  shape: { whole?: boolean; maxDecimals?: number } = {},
): string | null {
  if (typed.trim() !== '' && !Number.isFinite(Number(typed))) {
    return 'Enter a number.';
  }
  if (typed.trim() !== '') {
    const decimals = decimalPlaces(typed);
    if (shape.whole && decimals > 0) {
      return 'Use a whole number.';
    }
    if (shape.maxDecimals !== undefined && decimals > shape.maxDecimals) {
      return `Use up to ${shape.maxDecimals} decimals.`;
    }
  }
  const value = Number(typed);
  if (value < 0) {
    return 'Enter 0 or more.';
  }
  if (value > limit) {
    return kind === 'quantity'
      // The limit of a return is what is left of the line, not what was sold (#1600).
      ? `Only ${limitText(limit)} left to return. Enter ${limitText(limit)} or less.`
      : `This line was billed ${limitText(limit)}. Enter ${limitText(limit)} or less.`;
  }
  return null;
}
