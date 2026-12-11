import type { Invoice } from '../types/api';

export type InvoiceCreditStatusMeta = {
  label: string;
  background: string;
  color: string;
};

export const invoiceCreditStatusMeta: Record<Invoice['credit_status'], InvoiceCreditStatusMeta> = {
  not_credited: { label: 'Not credited', background: '#e0f2fe', color: '#075985' },
  partially_credited: { label: 'Partially credited', background: '#fef3c7', color: '#92400e' },
  fully_credited: { label: 'Fully credited', background: '#dcfce7', color: '#166534' },
};

/** A goods return's badge for a bill with nothing left to return (#1600), in place of the credit status. */
export const fullyReturnedMeta: InvoiceCreditStatusMeta = {
  label: 'Fully returned',
  background: '#e2e8f0',
  color: '#334155',
};
