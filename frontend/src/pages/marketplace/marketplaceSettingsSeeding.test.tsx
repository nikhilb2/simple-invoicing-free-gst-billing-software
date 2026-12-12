import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { MarketplaceConnection } from '../../features/marketplace/types';

/**
 * The settings form is seeded from the connection once per connection `id`.
 * The sync poll refetches the connection every 60 s, so seeding on every
 * response would wipe out whatever the user was typing. Vitest runs without a
 * DOM here, so this drives the hooks by hand like PdfPreview.test.tsx does and
 * inspects the state slots the page's effects write to.
 */

function connection(overrides: Partial<MarketplaceConnection> = {}): MarketplaceConnection {
  return {
    id: 7,
    status: 'connected',
    base_url: 'https://marketplace.example.com',
    remote_seller_id: 'SELLER-DEMO-42',
    credential_prefix: 'si_abcd',
    gstin: '27ABCDE1234F1Z5',
    legal_name: 'Demo Traders',
    last_sync_at: null,
    last_sync_error: null,
    auto_accept: false,
    auto_accept_max_amount: '5000.00',
    auto_post: true,
    ...overrides,
  };
}

async function mountPage() {
  vi.resetModules();

  let currentConnection: MarketplaceConnection | undefined = connection();

  const states: unknown[] = [];
  const refs: Array<{ current: unknown }> = [];
  const effects: Array<{ deps: unknown[] | undefined; cleanup?: () => void }> = [];
  let hookPos = 0;
  let pendingEffects: Array<{ index: number; fn: () => void | (() => void) }> = [];

  let SettingsPage!: typeof import('./MarketplaceSettingsPage').default;

  function render() {
    hookPos = 0;
    pendingEffects = [];
    renderToStaticMarkup(<SettingsPage />);
    for (const item of pendingEffects) {
      effects[item.index]?.cleanup?.();
      const cleanup = item.fn();
      effects[item.index] = {
        ...effects[item.index],
        cleanup: typeof cleanup === 'function' ? cleanup : undefined,
      };
    }
  }

  vi.doMock('../../features/marketplace/useMarketplaceSync', () => ({
    useMarketplaceConnection: () => ({ data: currentConnection, isLoading: false }),
  }));
  vi.doMock('../../features/invoices/api', () => ({ fetchCompanyProfile: () => Promise.resolve(null) }));
  vi.doMock('../../features/marketplace/api', () => ({
    disconnectMarketplace: vi.fn(),
    fetchMarketplaceDefaults: () => Promise.resolve({ base_url: null }),
    fetchMarketplaceMeta: vi.fn(),
    registerConnection: vi.fn(),
    rotateCredential: vi.fn(),
    updateConnection: vi.fn(),
  }));
  vi.doMock('@tanstack/react-query', () => ({
    useQueryClient: () => ({ invalidateQueries: vi.fn() }),
    useQuery: () => ({ data: undefined, isLoading: false, error: null, isFetching: false }),
    useMutation: () => ({ mutate: vi.fn(), isPending: false }),
  }));

  vi.doMock('react', async (importOriginal) => {
    const actual = await importOriginal<typeof import('react')>();
    return {
      ...actual,
      useState: <T,>(initial: T | (() => T)) => {
        const idx = hookPos++;
        if (!(idx in states)) {
          states[idx] = typeof initial === 'function' ? (initial as () => T)() : initial;
        }
        const setState = (next: T | ((prev: T) => T)) => {
          states[idx] = typeof next === 'function' ? (next as (prev: T) => T)(states[idx] as T) : next;
        };
        return [states[idx] as T, setState] as const;
      },
      useRef: <T,>(initial: T) => {
        const idx = hookPos++;
        if (!(idx in refs)) refs[idx] = { current: initial };
        return refs[idx] as { current: T };
      },
      useEffect: (fn: () => void | (() => void), deps?: unknown[]) => {
        const idx = hookPos++;
        const prev = effects[idx];
        const changed =
          !prev ||
          !deps ||
          !prev.deps ||
          deps.length !== prev.deps.length ||
          deps.some((dep, i) => !Object.is(dep, prev.deps![i]));
        if (changed) {
          effects[idx] = { deps, cleanup: prev?.cleanup };
          pendingEffects.push({ index: idx, fn });
        }
      },
    };
  });

  SettingsPage = (await import('./MarketplaceSettingsPage')).default;
  render();

  return {
    html: () => renderToStaticMarkup(<SettingsPage />),
    states,
    /** A refetch of the connection, as the 60 s sync poll produces. */
    refetch: (next: MarketplaceConnection) => {
      currentConnection = next;
      render();
    },
  };
}

describe('MarketplaceSettingsPage seeding', () => {
  it('shows the remote seller id', async () => {
    const page = await mountPage();
    expect(page.html()).toContain('SELLER-DEMO-42');
  });

  it('keeps a typed value across a refetch of the same connection', async () => {
    const page = await mountPage();
    // The first seed must happen at all: the old key was seller_id, which the
    // backend never sends, so the form was never seeded.
    const cap = page.states.indexOf('5000.00');
    expect(cap).toBeGreaterThanOrEqual(0);
    expect(page.states).toContain(true); // auto_post
    expect(page.states).toContain(false); // auto_accept

    // The user types a new cap, then the poll returns the saved values again.
    page.states[cap] = '7500';
    page.refetch(connection());

    expect(page.states[cap]).toBe('7500');
  });

  it('re-seeds when the connection identity changes', async () => {
    const page = await mountPage();
    page.refetch(connection({ id: 8, auto_accept: true, auto_accept_max_amount: '900.00' }));

    expect(page.states).toContain('900.00');
    expect(page.states).not.toContain('5000.00');
  });
});
