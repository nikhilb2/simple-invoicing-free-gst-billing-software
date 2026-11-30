import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import AuthLayout from './AuthLayout';
import { GUIDE_URL } from '../utils/guideUrl';

describe('AuthLayout', () => {
  it('speaks to a shop owner, not to a developer', () => {
    const html = renderToStaticMarkup(<AuthLayout title="Login">form</AuthLayout>);
    expect(html).toContain('GST-ready tax invoices');
    expect(html).toContain('Send on WhatsApp or email');
    expect(html).toContain('Track your stock');
    expect(html).toContain('See who owes you');
    expect(html).not.toMatch(/JWT|Bearer|backend|frontend|API\b/);
  });

  it('offers WhatsApp support and the user guide below the page content, both in a new tab', () => {
    const html = renderToStaticMarkup(<AuthLayout title="Login"><p id="page-content" /></AuthLayout>);
    const start = html.indexOf('class="auth-help"');
    const help = html.slice(start, html.indexOf('login-card__github'));
    expect(html.indexOf('id="page-content"')).toBeLessThan(start);
    expect(help).toContain('Need help?');
    expect(help.indexOf('WhatsApp us')).toBeLessThan(help.indexOf('User guide'));
    expect(help).toContain('href="https://wa.me/919871052105"');
    expect(help).toContain(`href="${GUIDE_URL}"`);
    expect(help.match(/class="link-button link-button--tap"/g)).toHaveLength(2);
    expect(help.match(/target="_blank"/g)).toHaveLength(2);
    expect(help.match(/rel="noopener noreferrer"/g)).toHaveLength(2);
  });
});
