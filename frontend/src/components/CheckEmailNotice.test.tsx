import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import CheckEmailNotice from './CheckEmailNotice';

const IG =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/UQ1A; wv) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36 Instagram 358.0.0.47.97 Android';

function render(email: string, userAgent = '') {
  return renderToStaticMarkup(
    <MemoryRouter>
      <CheckEmailNotice email={email} onChangeAddress={vi.fn()} onResend={vi.fn()} toasts={null} userAgent={userAgent} />
    </MemoryRouter>,
  ).replace(/<!-- -->/g, '');
}

describe('CheckEmailNotice', () => {
  it('shows the address on its own line with a way to change it', () => {
    const html = render('dev-signup-check@gmaui.com');
    expect(html).toContain('<p class="sent-address">dev-signup-check@gmaui.com</p>');
    expect(html).toContain('Wrong address? Change it');
    expect(html).toContain('type="button"');
  });

  it('lists the three steps matching the email, then the mail button, Spam hint and resend', () => {
    const html = render('a@gmail.com');
    expect(html).toContain('We sent a link to:');
    expect(html).toContain('list-style:decimal');
    const order = [
      'Wrong address? Change it',
      '<strong>Simple Invoicing</strong>',
      'Confirm your email address',
      '<strong>Confirm and choose a password</strong>',
      'Choose a password. You’re in.',
      'Open Gmail',
      'Not in your inbox? Look in Spam or Promotions. The link works for 24 hours.',
      'Send the email again',
      'Already confirmed, or signed up with Google before?',
      '>Sign in<',
    ].map((t) => html.indexOf(t));
    expect(order.every((n) => n >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it('opens Gmail in a new tab', () => {
    const html = render('a@gmail.com');
    expect(html).toContain('href="https://mail.google.com/"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).toContain('min-height:44px');
  });

  it.each([
    ['a@googlemail.com', 'Open Gmail'],
    ['a@hotmail.com', 'Open Outlook'],
    ['a@ymail.com', 'Open Yahoo Mail'],
  ])('%s shows %s', (email, label) => {
    expect(render(email)).toContain(label);
  });

  it('shows no mail button for other addresses or in an in-app browser', () => {
    for (const html of [render('a@example.com'), render('a@gmail.com', IG)]) {
      expect(html).not.toMatch(/Open (Gmail|Outlook|Yahoo Mail)/);
      expect(html).toContain('Send the email again');
    }
  });

  it('has a quiet Sign in link to /login and no old buttons', () => {
    const html = render('a@example.com');
    expect(html).toContain('href="/login"');
    expect(html).not.toContain('Go to sign in');
    expect(html).not.toContain('Forgot your password?');
    expect(html).not.toContain('forgot-password');
    expect(html).not.toContain('Resend verification email');
  });
});
