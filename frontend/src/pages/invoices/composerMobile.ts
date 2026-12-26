/** Words and routes for the phone layout of the invoice composer (#976). */

export const COMPOSER_PHONE_DESCRIPTION = 'Pick the customer, add items, save.';

/** Where "Saved invoices" goes: the list of saved bills, or of quotations. */
export function savedDocumentsRoute(isQuote: boolean): string {
  return isQuote ? '/quotations' : '/invoices-view';
}

export function savedDocumentsLabel(isQuote: boolean): string {
  return isQuote ? 'Saved quotations →' : 'Saved invoices →';
}

/** The one muted line that replaces the Billing company card (#976, #1213). Plain text: no link.
 * Returns an empty string while the company is still loading (`null`/`undefined`) so it never
 * flashes "business name not set" before the query resolves (#1926). */
export function billingAsLine(companyName?: string | null, gst?: string | null): string {
  if (companyName == null) return '';
  const name = companyName.trim();
  if (!name) return 'Billing as: business name not set';
  const gstin = gst?.trim();
  return gstin ? `Billing as ${name} · GSTIN ${gstin}` : `Billing as ${name}`;
}

/** Left side of the sticky bar. `amount` is already formatted with its currency. */
export function totalBarLabel(amount: string): string {
  return `Total ${amount}`;
}

/** True for a new document: the "Order entry" header is left out, and only Editing / Converting titles show (#1213). */
export function isDefaultEntry(state: { editingInvoiceId?: unknown; editingQuotation?: unknown; conversion?: unknown; challanConversion?: unknown }): boolean {
  return !state.editingInvoiceId && !state.editingQuotation && !state.conversion && !state.challanConversion;
}
