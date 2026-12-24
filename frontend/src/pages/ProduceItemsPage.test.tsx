import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import type { BOMComponent, Product } from '../types/api';
import ProduceItemsPage from './ProduceItemsPage';

const mocks = vi.hoisted(() => ({
  useEffect: vi.fn(),
  useState: vi.fn(),
  useRef: vi.fn(),
  fetchBOM: vi.fn(),
  fetchProductionHistory: vi.fn(),
  produceBatch: vi.fn(),
}));

vi.mock('../services/bomApi', () => ({
  fetchBOM: mocks.fetchBOM,
  fetchProductionHistory: mocks.fetchProductionHistory,
  produceBatch: mocks.produceBatch,
}));

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  return {
    ...actual,
    useEffect: mocks.useEffect,
    useRef: mocks.useRef,
    useState: (initial: unknown) => mocks.useState(initial) ?? actual.useState(initial as never),
  };
});

const sampleProduct: Product = {
  id: 1,
  name: 'Notebook Pack of 5',
  sku: 'NB-5',
  description: null,
  price: 150,
  gst_rate: 12,
  hsn_sac: null,
  unit: 'Pieces',
  allow_decimal: false,
  is_producable: true,
  track_serials: false,
  production_cost: null,
  maintain_inventory: true,
  created_at: '2026-04-01T00:00:00',
};

const sampleBom: BOMComponent[] = [
  {
    id: 1,
    product_id: 1,
    component_product_id: 2,
    quantity_required: 1,
    created_at: null,
    component_sku: 'COVER',
    component_name: 'Cover Board',
    component_price: 10,
    component_unit: 'Pieces',
    component_allow_decimal: false,
    component_stock: 5,
    component_maintain_inventory: true,
  },
];

type ReactNodeLike = { type?: unknown; props?: Record<string, unknown> };

function collectElements(node: unknown, out: ReactNodeLike[] = []): ReactNodeLike[] {
  if (!node || typeof node !== 'object') return out;
  if (Array.isArray(node)) {
    for (const item of node) collectElements(item, out);
    return out;
  }
  const el = node as ReactNodeLike;
  out.push(el);
  if (el.props?.children) collectElements(el.props.children, out);
  return out;
}

function setupProducePage(options: {
  quantity: string;
  products?: Product[];
  loadingProducts?: boolean;
  produceShouldFail?: boolean;
  directCall?: boolean;
}) {
  const setQuantity = vi.fn();
  const setNotes = vi.fn();
  const setSuccess = vi.fn();
  const setError = vi.fn();
  const focus = vi.fn();
  const callOrder: string[] = [];

  mocks.useEffect.mockReset();
  mocks.fetchProductionHistory.mockReset().mockResolvedValue({ items: [], total: 0, total_pages: 1 });
  mocks.produceBatch.mockReset().mockImplementation(async () => {
    callOrder.push('produceBatch');
    if (options.produceShouldFail) throw new Error('Stock mismatch');
    return { message: 'ok' };
  });
  mocks.fetchBOM.mockReset().mockImplementation(async () => {
    callOrder.push('fetchBOM');
    return sampleBom;
  });

  let stateIndex = 0;
  let refIndex = 0;
  mocks.useRef.mockReset().mockImplementation((initial: unknown) => {
    refIndex += 1;
    return { current: refIndex === 1 ? { focus } : initial };
  });
  mocks.useState.mockReset().mockImplementation((initial: unknown) => {
    stateIndex += 1;
    if (stateIndex === 1) return [options.products ?? [sampleProduct], vi.fn()];
    if (stateIndex === 2) return [options.loadingProducts ?? false, vi.fn()];
    if (stateIndex === 3) return [options.products ? null : sampleProduct, vi.fn()];
    if (stateIndex === 4) return [options.products ? [] : sampleBom, vi.fn()];
    if (stateIndex === 6) return [options.quantity, (value: string) => {
      callOrder.push(`setQuantity:${value}`);
      setQuantity(value);
    }];
    if (stateIndex === 7) return ['', setNotes];
    if (stateIndex === 12) return [0, vi.fn()];
    if (stateIndex === 13) return [true, vi.fn()];
    if (stateIndex === 14) return ['', setError];
    if (stateIndex === 15) return ['', setSuccess];
    if (options.directCall) return [typeof initial === 'function' ? (initial as () => unknown)() : initial, vi.fn()];
  });

  return {
    ProduceItemsPage,
    setQuantity,
    setSuccess,
    setError,
    focus,
    callOrder,
    produceBatch: mocks.produceBatch,
    fetchBOM: mocks.fetchBOM,
  };
}

describe('ProduceItemsPage post-produce quantity clearing (issue 1467)', () => {
  it('shows placeholder, disabled button without ?, and no shortfall when quantity is empty', () => {
    const { ProduceItemsPage } = setupProducePage({ quantity: '' });
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <ProduceItemsPage />
      </MemoryRouter>,
    );
    expect(html).toContain('placeholder="e.g. 10"');
    expect(html).toContain('>Produce Notebook Pack of 5</button>');
    expect(html).not.toContain('Produce ? ×');
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Produce Notebook Pack of 5<\/button>/);
    expect(html).not.toContain('Short by');
  });

  it('shows quantity in the Produce button when a valid quantity is typed', () => {
    const { ProduceItemsPage } = setupProducePage({ quantity: '3' });
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <ProduceItemsPage />
      </MemoryRouter>,
    );
    expect(html).toContain('>Produce 3 × Notebook Pack of 5</button>');
  });

  it('clears quantity before refreshing BOM on a successful produce run', async () => {
    const { ProduceItemsPage, setQuantity, setSuccess, callOrder } = setupProducePage({
      quantity: '3',
      directCall: true,
    });
    const tree = ProduceItemsPage();
    const form = collectElements(tree).find((el) => el.type === 'form');
    expect(form).toBeDefined();
    await (form!.props!.onSubmit as (e: { preventDefault: () => void }) => Promise<void>)({ preventDefault: vi.fn() });

    expect(setQuantity).toHaveBeenCalledWith('');
    expect(setSuccess).toHaveBeenCalledWith('Produced 3 × Notebook Pack of 5 successfully.');
    expect(callOrder.indexOf('setQuantity:')).toBeLessThan(callOrder.indexOf('fetchBOM'));
  });

  it('keeps the typed quantity when produce fails', async () => {
    const { ProduceItemsPage, setQuantity, setError } = setupProducePage({
      quantity: '3',
      produceShouldFail: true,
      directCall: true,
    });
    const tree = ProduceItemsPage();
    const form = collectElements(tree).find((el) => el.type === 'form');
    await (form!.props!.onSubmit as (e: { preventDefault: () => void }) => Promise<void>)({ preventDefault: vi.fn() });

    expect(setQuantity).not.toHaveBeenCalled();
    expect(setError).toHaveBeenCalledWith('Stock mismatch');
  });
});

describe('ProduceItemsPage empty state and wording (issue 1898)', () => {
  it('shows a clear action linking to /catalogue?new=made-in-house and avoids jargon', () => {
    const { ProduceItemsPage } = setupProducePage({ quantity: '', products: [] });
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <ProduceItemsPage />
      </MemoryRouter>,
    );
    expect(html).toContain('Nothing to produce yet');
    expect(html).toContain('Products you make yourself show here. Add one, then list the parts it uses.');
    expect(html).toContain('Make a product from its parts. Pick what to make and how many; the parts come off your stock.');
    expect(html).toContain('href="/catalogue?new=made-in-house"');
    expect(html).toContain('class="button button--primary empty-state__cta"');
    expect(html).toContain('Add a product you make');
    expect(html).toContain('href="/catalogue"');
    expect(html).toContain('class="link-button link-button--tap"');
    expect(html).toContain('Already in your list? Open Products &amp; Stock');
    expect(html.toLowerCase()).not.toContain('producable');
    expect(html.toLowerCase()).not.toContain('bill of materials');
  });

  it('uses plain wording while loading products', () => {
    const { ProduceItemsPage } = setupProducePage({ quantity: '', products: [], loadingProducts: true });
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <ProduceItemsPage />
      </MemoryRouter>,
    );
    expect(html).toContain('Loading products you make…');
    expect(html.toLowerCase()).not.toContain('producable');
  });
});
