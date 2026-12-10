const OUTSIDE_ACTIVE_FY = 'invoice_date_outside_fy';

/**
 * Builds the additional warning text for a successfully saved invoice.
 * Non-date warnings are shown in the same toast; long lists are capped at
 * three entries and tell the owner how many remain.
 */
export function invoiceSaveWarningMessage(
  warnings: string[] | null | undefined,
  dateWarningMessage = '',
): string {
  if (!warnings?.length) return '';

  const messages: string[] = [];
  if (warnings.includes(OUTSIDE_ACTIVE_FY) && dateWarningMessage) {
    messages.push(dateWarningMessage);
  }

  const otherWarnings = warnings.filter((warning) => warning && warning !== OUTSIDE_ACTIVE_FY);
  messages.push(...otherWarnings.slice(0, 3).map((warning) => `⚠️ ${warning}`));
  if (otherWarnings.length > 3) {
    messages.push(`and ${otherWarnings.length - 3} more.`);
  }
  if (otherWarnings.length > 0) {
    messages.push('Check it with your supplier.');
  }

  return messages.join(' ');
}
