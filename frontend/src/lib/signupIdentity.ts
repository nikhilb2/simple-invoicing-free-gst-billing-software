import { registerAccount } from '../api/auth';
import type { RegisterRequest } from '../types/api';
import { identifyUser } from './analytics';

/**
 * Ties the browser that starts a sign-up to the person who signs up.
 *
 * Identity used to be set only in setSession, after the email link or the Google
 * return, which is often another browser: the pageviews, UTM tags and replay of
 * the sign-up visit then stayed on an orphan anonymous person. The Google path
 * sends the anonymous id on the login URL instead (see oauthLoginUrl), and the
 * server merges it on sign-up. No-op when PostHog is not configured.
 */

/**
 * Email sign-up: identifies only after the API accepted the request, so a failed
 * or rate-limited call never merges this browser into the typed address.
 */
export async function registerAndIdentify(payload: RegisterRequest) {
  const res = await registerAccount(payload);
  identifyUser(payload.email, { email: payload.email });
  return res;
}
