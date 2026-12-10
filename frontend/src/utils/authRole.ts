import type { UserProfile } from '../types/api';

/** The company role wins; the global role is the fallback until /auth/me reports one. */
export function deriveIsAdmin(
  companyRole: UserProfile['role'] | null | undefined,
  userRole: UserProfile['role'] | null | undefined,
): boolean {
  return (companyRole ?? userRole) === 'admin';
}

export type PaymentChangePermission = 'allowed' | 'staff' | 'unknown';

/**
 * Payment edits/cancellations are available to admins and managers in the
 * active company. Return "unknown" until the profile has loaded so the UI
 * never briefly exposes controls to a staff user.
 */
export function paymentChangePermission(
  companyRole: UserProfile['role'] | null | undefined,
  userRole: UserProfile['role'] | null | undefined,
  profileLoaded: boolean,
): PaymentChangePermission {
  if (!profileLoaded) return 'unknown';
  const role = companyRole ?? userRole;
  if (role === 'admin' || role === 'manager') return 'allowed';
  if (role === 'staff') return 'staff';
  return 'unknown';
}
