import { Link } from 'react-router-dom';
import type { ReactNode } from 'react';
import { captureEvent } from '../lib/analytics';
import { mailLinkFor } from '../utils/checkEmail';
import { isInAppBrowser } from '../utils/inAppBrowser';

type Props = {
  email: string;
  onChangeAddress: () => void;
  onResend: () => void;
  toasts: ReactNode;
  /** Injected by tests; defaults to the browser's own. */
  userAgent?: string;
};

const TAP_HEIGHT = { minHeight: '44px' } as const;

// Shown after email sign-up. The address gets its own line so a typo is easy to
// spot, with a way back to the form (name and email still filled in). The steps
// match the real email: subject in backend/src/services/platform_mail.py, button
// in email_templates/verify_email.html. Change them together.
export default function CheckEmailNotice({
  email,
  onChangeAddress,
  onResend,
  toasts,
  userAgent = typeof navigator === 'undefined' ? '' : navigator.userAgent,
}: Props) {
  const mail = mailLinkFor(email, isInAppBrowser(userAgent));
  return (
    <>
      <div>
        <p className="eyebrow">Almost there</p>
        <h2 className="page-title">Check your email</h2>
        <p className="section-copy">We sent a link to:</p>
        <p className="sent-address">{email}</p>
        <button type="button" className="link-button link-button--tap" onClick={onChangeAddress}>
          Wrong address? Change it
        </button>
        <ol className="section-copy" style={{ listStyle: 'decimal', paddingLeft: '1.25em', display: 'grid', gap: '8px' }}>
          <li>
            Open the email from <strong>Simple Invoicing</strong>: &ldquo;Confirm your email address&rdquo;.
          </li>
          <li>
            Tap <strong>Confirm and choose a password</strong>.
          </li>
          <li>Choose a password. You&rsquo;re in.</li>
        </ol>
      </div>
      {toasts}
      {mail ? (
        <a
          className="button button--primary"
          style={TAP_HEIGHT}
          href={mail.href}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => captureEvent('check_email_open_mail_clicked', { provider: mail.provider })}
        >
          {mail.label}
        </a>
      ) : null}
      <p className="muted-text" style={{ margin: 0 }}>
        Not in your inbox? Look in Spam or Promotions. The link works for 24 hours.
      </p>
      <button type="button" className="button button--ghost" style={TAP_HEIGHT} onClick={onResend}>
        Send the email again
      </button>
      {/* People who signed up before, often with Google, land here and wait for a
          link; the way back in is small, since a new sign-up has no password yet. */}
      <div className="stack" style={{ gap: '8px', borderTop: '1px solid var(--line)', paddingTop: '16px' }}>
        <p className="muted-text" style={{ margin: 0 }}>
          Already confirmed, or signed up with Google before?
        </p>
        <Link to="/login" className="link-button link-button--tap">Sign in</Link>
      </div>
    </>
  );
}
