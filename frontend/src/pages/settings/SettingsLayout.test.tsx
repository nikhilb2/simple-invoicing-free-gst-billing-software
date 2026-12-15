import { renderToString } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({
    isAdmin: true,
    canManagePlatform: false,
    companyRole: 'admin',
    userRole: 'admin',
  }),
}));

import SettingsLayout from './SettingsLayout';

function renderAt(path: string) {
  return renderToString(
    <MemoryRouter initialEntries={[path]}>
      <SettingsLayout>
        <div>Content</div>
      </SettingsLayout>
    </MemoryRouter>,
  );
}

describe('SettingsLayout', () => {
  it('omits the All settings back link on /settings and starts with Company', () => {
    const html = renderAt('/settings');

    expect(html).not.toContain('All settings');
    expect(html).not.toContain('settings-nav__back');

    const hrefs = [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
    expect(hrefs[0]).toBe('/settings/company');
    expect(html).toContain('Company');
  });

  it('renders the All settings back link pointing to /settings on sub-pages', () => {
    const html = renderAt('/settings/company');

    expect(html).toContain('All settings');
    expect(html).toContain('settings-nav__back');
    expect(html).not.toContain('settings-nav__back--active');

    const hrefs = [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
    expect(hrefs[0]).toBe('/settings');
    expect(hrefs[1]).toBe('/settings/company');
    expect(html).toContain('settings-nav__link--active');
  });
});
