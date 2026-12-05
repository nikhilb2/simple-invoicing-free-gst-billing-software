/**
 * The inline error for a credit-note line whose credited quantity or discount
 * is out of range (#1089).
 *
 * The browser's number validation only pops a bubble that fades away, so the
 * lines validate by hand: the error shows under the row on blur and on submit,
 * and the preview total leaves the line out until it is fixed. `limitText`
 * formats the limit the way the app writes it (a whole quantity as typed, a
 * money amount through the currency formatter).
 */
export type CreditLineErrorKind = 'quantity' | 'discount';

export function creditLineError(
  kind: CreditLineErrorKind,
  value: number,
  limit: number,
  limitText: (limit: number) => string = String,
): string | null {
  if (value < 0) {
    return 'Enter 0 or more.';
  }
  if (value > limit) {
    return kind === 'quantity'
      ? `You sold ${limitText(limit)}. Enter ${limitText(limit)} or less.`
      : `This line was billed ${limitText(limit)}. Enter ${limitText(limit)} or less.`;
  }
  return null;
}
