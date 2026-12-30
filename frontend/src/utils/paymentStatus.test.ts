import { describe, expect, it } from 'vitest';
import { paymentStatusChip } from './paymentStatus';

describe('paymentStatusChip', () => {
  it('uses the Dashboard words and chips', () => {
    expect(paymentStatusChip('paid')).toEqual({ label: 'Paid', className: 'status-chip status-chip--success' });
    expect(paymentStatusChip('partial')).toEqual({ label: 'Part paid', className: 'status-chip status-chip--pending' });
    expect(paymentStatusChip('unpaid')).toEqual({ label: 'Unpaid', className: 'status-chip status-chip--error' });
  });
});
