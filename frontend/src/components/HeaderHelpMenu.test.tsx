import { renderToString } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import HeaderHelpMenu, { HelpMenuItems } from './HeaderHelpMenu';
import { GUIDE_URL } from './SetupLayout';

// GUIDE_URL lives in SetupLayout, which pulls in the auth context.
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ logout: () => undefined }) }));
vi.mock('./UpdateAvailableToast', () => ({ default: () => null }));

describe('HeaderHelpMenu', () => {
  it('renders a closed "Help" menu button with no items', () => {
    const html = renderToString(<HeaderHelpMenu />);
    expect(html).toContain('aria-label="Help"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toMatch(/aria-controls="[^"]+"/);
    // A disclosure, not an ARIA menu: no menu roles to promise arrow-key handling.
    expect(html).not.toContain('aria-haspopup');
    expect(html).not.toContain('User guide');
  });

  it('lists the user guide and WhatsApp help, both opening in a new tab', () => {
    const html = renderToString(<HelpMenuItems id="help-panel" onChoose={() => {}} />);
    expect(html).toContain('id="help-panel"');
    expect(html).not.toContain('role="menu');
    expect(html.indexOf('User guide')).toBeLessThan(html.indexOf('Help on WhatsApp'));
    expect(html).toContain(`href="${GUIDE_URL}"`);
    // No prefilled message, same as the bubble.
    expect(html).toContain('href="https://wa.me/919871052105"');
    expect(html.match(/target="_blank"/g)).toHaveLength(2);
    expect(html.match(/rel="noopener noreferrer"/g)).toHaveLength(2);
  });
});
