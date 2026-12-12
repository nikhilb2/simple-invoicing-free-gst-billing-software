import type { ReactNode } from 'react';
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';

// The route guards' company check (#1733), rendered through the real routes.

const auth = vi.hoisted(() => {
  vi.stubGlobal('localStorage', { getItem: () => null });
  return { isAuthenticated: true, isAdmin: true, canManagePlatform: false, profileLoaded: true };
});

vi.mock('./context/AuthContext', () => ({
  AuthProvider: ({ children }: { children: ReactNode }) => children,
  useAuth: () => auth,
}));
vi.mock('./components/Layout', () => ({ default: ({ children }: { children: ReactNode }) => children }));
vi.mock('./components/SetupLayout', () => ({ default: ({ children }: { children: ReactNode }) => <main data-frame="setup">{children}</main> }));
vi.mock('./pages/InvoicesPage', () => ({ default: () => <h1>Invoice composer</h1> }));
vi.mock('./pages/CompanyPage', () => ({ default: () => <h1>Company page</h1> }));
vi.mock('./pages/settings/SettingsOverviewPage', () => ({ default: () => <h1>Settings overview</h1> }));

import App from './App';

const LOADING = 'Loading company profile...';
const FAILED = 'We couldn&#x27;t load your business details.';

function axiosError(status: number, detail: unknown = 'x') {
  return Object.assign(new Error(`Request failed with status code ${status}`), {
    isAxiosError: true,
    response: { status, data: { detail } },
  });
}
const companyRequired = () => axiosError(409, { code: 'company_required', message: 'Create a company to get started.' });

type CacheState = { data?: unknown; error?: unknown };

/**
 * `state` is what the company query holds when the page renders. undefined:
 * nothing yet (first load). React Query keeps `data` when a refetch fails, so
 * { data, error } is "had a company, then a refetch failed".
 */
function render(path: string, state?: CacheState) {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retryOnMount: false } } });
  if (state) {
    const query = client.getQueryCache().build(client, { queryKey: ['company-setup-required'] });
    const now = Date.now();
    query.setState({
      data: state.data,
      dataUpdatedAt: state.data === undefined ? 0 : now,
      error: (state.error ?? null) as Error | null,
      errorUpdatedAt: state.error ? now : 0,
      status: state.error ? 'error' : 'success',
      fetchStatus: 'idle',
    });
  }
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const named = { id: 7, name: 'Sharma General Store' };

afterEach(() => onlineManager.setOnline(true));
afterAll(() => vi.unstubAllGlobals());

describe('a user who already has a business (issue 1733)', () => {
  it.each([
    ['409 company_required', companyRequired()],
    ['500', axiosError(500)],
    ['network error', Object.assign(new Error('Network Error'), { isAxiosError: true })],
    ['timeout', Object.assign(new Error('timeout of 10000ms exceeded'), { isAxiosError: true, code: 'ECONNABORTED' })],
  ])('stays on the composer when a refetch fails with a %s', (_label, error) => {
    const html = render('/invoices', { data: named, error });
    // <Navigate> renders nothing: the composer being there proves no redirect.
    expect(html).toContain('<h1>Invoice composer</h1>');
    expect(html).not.toContain(FAILED);
  });

  it('is not sent to setup from the settings overview by a failed refetch', () => {
    expect(render('/settings', { data: named, error: companyRequired() })).toContain('<h1>Settings overview</h1>');
  });

  it('is sent from the setup page to the composer', () => {
    const html = render('/settings/company?setup=required', { data: named });
    expect(html).not.toContain('Company page');
    expect(html).not.toContain(LOADING);
  });

  it('still opens Company settings without ?setup=required', () => {
    expect(render('/settings/company', { data: named })).toContain('<h1>Company page</h1>');
  });
});

describe('a user with no company', () => {
  it('goes to setup on a 409 company_required first answer', () => {
    const html = render('/invoices', { error: companyRequired() });
    expect(html).not.toContain('Invoice composer');
    expect(html).not.toContain(FAILED);
    expect(html).not.toContain(LOADING);
  });

  it('gets the setup form in the setup frame', () => {
    const html = render('/settings/company?setup=required', { error: companyRequired() });
    expect(html).toContain('<main data-frame="setup"><h1>Company page</h1></main>');
  });
});

describe('"Loading company profile..." and its failure', () => {
  it('waits on the first load instead of redirecting while the browser is offline', () => {
    onlineManager.setOnline(false);
    const html = render('/invoices');
    expect(html).toContain(LOADING);
    expect(html).not.toContain('Invoice composer');
  });

  it.each([
    ['500', axiosError(500)],
    ['network error', Object.assign(new Error('Network Error'), { isAxiosError: true })],
    ['non-profile answer', new Error('The company profile answer was not a profile')],
  ])('offers Try again on the guard when the first load fails with a %s', (_label, error) => {
    const html = render('/invoices', { error });
    expect(html).toContain(FAILED);
    expect(html).toContain('Check your internet and try again.');
    expect(html).toContain('<button type="button" class="button button--primary empty-state__cta">Try again</button>');
    expect(html).not.toContain('Invoice composer');
    expect(html).not.toContain('500');
  });

  it('offers Try again on the setup route guard too', () => {
    expect(render('/settings/company?setup=required', { error: axiosError(503) })).toContain(FAILED);
  });
});

describe('a session that ended (issue 1098)', () => {
  it('renders neither setup, loading nor Try again on a 401', () => {
    const html = render('/invoices', { error: axiosError(401) });
    expect(html).not.toContain('Invoice composer');
    expect(html).not.toContain(LOADING);
    expect(html).not.toContain(FAILED);
  });
});
