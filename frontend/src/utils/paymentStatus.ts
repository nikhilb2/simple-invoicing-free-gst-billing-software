/** The one set of words and chips for a bill's payment status, on every screen. */
export function paymentStatusChip(status: string): { label: string; className: string } {
  if (status === 'paid') return { label: 'Paid', className: 'status-chip status-chip--success' };
  if (status === 'partial') return { label: 'Part paid', className: 'status-chip status-chip--pending' };
  return { label: 'Unpaid', className: 'status-chip status-chip--error' };
}
