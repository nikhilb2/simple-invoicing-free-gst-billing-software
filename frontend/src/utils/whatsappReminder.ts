import formatCurrency, { formatDate } from './formatting';

export type WhatsAppReminderDetails = {
  customerName: string | null | undefined;
  invoiceNumber: string;
  outstandingAmount: number;
  currencyCode: string;
  dueDate: string | null | undefined;
  /** The bill's own date, printed when it has no due date. */
  invoiceDate?: string | null;
  overdue: boolean;
};

/**
 * Prefilled WhatsApp reminder text for one due invoice.
 *
 * Kept pure and separate from the page so the wording is easy to change
 * and to test without rendering. The caller turns this text into a link
 * with buildWhatsAppUrl, which encodes it for wa.me.
 *
 * Wording choice: an overdue invoice says it was due on its due date and
 * is still outstanding, while a not yet due invoice says it is due on its
 * due date. A bill with no due date is never called due or overdue: it says
 * the bill, dated by its invoice date, is still pending.
 */
export function buildWhatsAppReminderMessage(details: WhatsAppReminderDetails): string {
  const name = details.customerName?.trim() || 'there';
  const amount = formatCurrency(details.outstandingAmount, details.currencyCode);
  const dueLabel = details.dueDate ? formatDate(details.dueDate) : null;

  if (!dueLabel) {
    const dated = details.invoiceDate ? ` dated ${formatDate(details.invoiceDate)}` : '';
    return `Hi ${name}, a friendly reminder: Bill ${details.invoiceNumber}${dated} for ${amount} is still pending. Please arrange payment at your earliest convenience. Thank you.`;
  }

  if (details.overdue) {
    return `Hi ${name}, a friendly reminder: invoice ${details.invoiceNumber} for ${amount} was due on ${dueLabel} and is still outstanding. Please arrange payment at your earliest convenience. Thank you.`;
  }

  return `Hi ${name}, a friendly reminder: invoice ${details.invoiceNumber} for ${amount} is due on ${dueLabel}. Please arrange payment by then. Thank you.`;
}
