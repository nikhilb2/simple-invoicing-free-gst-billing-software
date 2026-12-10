import { describe, expect, it } from 'vitest';
import { deriveIsAdmin, paymentChangePermission } from './authRole';

describe('deriveIsAdmin', () => {
  it('treats the creator of a company as admin although the global role is staff', () => {
    expect(deriveIsAdmin('admin', 'staff')).toBe(true);
  });

  it('lets the company role demote a globally admin user', () => {
    expect(deriveIsAdmin('staff', 'admin')).toBe(false);
  });

  it('falls back to the global role when no company role is known', () => {
    expect(deriveIsAdmin(null, 'admin')).toBe(true);
    expect(deriveIsAdmin(undefined, 'staff')).toBe(false);
  });

  it('is false before /auth/me has answered', () => {
    expect(deriveIsAdmin(null, null)).toBe(false);
  });
});

describe('paymentChangePermission', () => {
  it('allows admins and managers in the active company', () => {
    expect(paymentChangePermission('admin', 'staff', true)).toBe('allowed');
    expect(paymentChangePermission('manager', 'staff', true)).toBe('allowed');
  });

  it('identifies staff in the active company even if their global role differs', () => {
    expect(paymentChangePermission('staff', 'admin', true)).toBe('staff');
    expect(paymentChangePermission('staff', 'manager', true)).toBe('staff');
  });

  it('uses the global role only when no active-company role is available', () => {
    expect(paymentChangePermission(null, 'admin', true)).toBe('allowed');
    expect(paymentChangePermission(undefined, 'manager', true)).toBe('allowed');
    expect(paymentChangePermission(null, 'staff', true)).toBe('staff');
  });

  it('does not flash controls or the staff note before the profile has loaded', () => {
    expect(paymentChangePermission('admin', 'admin', false)).toBe('unknown');
    expect(paymentChangePermission('staff', 'staff', false)).toBe('unknown');
    expect(paymentChangePermission(null, null, true)).toBe('unknown');
  });
});
