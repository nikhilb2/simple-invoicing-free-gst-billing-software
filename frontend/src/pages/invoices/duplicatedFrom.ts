/**
 * Which bill the composer's Duplicate copied, for analytics only.
 *
 * Sent on save as `duplicated_from_invoice_id`; the server turns it into
 * `source: "duplicate"` on `invoice_created` plus an `invoice_duplicated` event.
 * Nothing is stored. A monthly-repeat bill also fills the form from an old bill,
 * but it is not a Duplicate and sends none.
 */
export function duplicatedFromFields(duplicatedFromId: number | null): { duplicated_from_invoice_id?: number } {
  return duplicatedFromId !== null && Number.isInteger(duplicatedFromId) && duplicatedFromId > 0
    ? { duplicated_from_invoice_id: duplicatedFromId }
    : {};
}
