import { beforeEach, describe, expect, it, vi } from 'vitest';

const saved = vi.hoisted(() => [] as string[]);

vi.mock('../api/auth', () => ({
  saveFirstInvoiceTourStatus: (status: string) => {
    saved.push(status);
    return Promise.resolve(status);
  },
}));

vi.mock('./useAuthStore', () => {
  const state = {
    userEmail: 'owner@example.invalid',
    firstInvoiceTourStatus: null as string | null,
    setFirstInvoiceTourStatus: (status: string) => {
      state.firstInvoiceTourStatus = status;
    },
  };
  return { useAuthStore: { getState: () => state } };
});

import { useFirstInvoiceTourStore } from './useFirstInvoiceTourStore';
import { useAuthStore } from './useAuthStore';

beforeEach(() => {
  saved.length = 0;
  useFirstInvoiceTourStore.setState({ phase: 'idle', owner: null, facts: null, lastStep: 1 });
});

describe('the first-invoice walkthrough can be started again', () => {
  it('starts after "Exit walkthrough" was recorded as skipped', () => {
    const tour = useFirstInvoiceTourStore.getState();
    tour.start();
    expect(useFirstInvoiceTourStore.getState()).toMatchObject({ phase: 'running', owner: 'owner@example.invalid' });

    tour.exit();
    expect(useFirstInvoiceTourStore.getState().phase).toBe('idle');
    expect(useAuthStore.getState().firstInvoiceTourStatus).toBe('skipped');
    expect(saved).toEqual(['skipped']);

    // "Show me how" on the composer.
    useFirstInvoiceTourStore.getState().start();
    expect(useFirstInvoiceTourStore.getState()).toMatchObject({ phase: 'running', owner: 'owner@example.invalid' });
  });

  it('records "completed" when the restarted walkthrough ends in an invoice', () => {
    const tour = useFirstInvoiceTourStore.getState();
    tour.start();
    tour.exit();
    tour.start();
    tour.invoiceCreated();
    expect(useFirstInvoiceTourStore.getState().phase).toBe('done');
    expect(saved).toEqual(['skipped', 'completed']);
  });
});

describe('lastStep', () => {
  it('keeps the step the invoice page last showed after it stops reporting', () => {
    useFirstInvoiceTourStore.getState().start();
    useFirstInvoiceTourStore.getState().report({
      ledgerCount: 1, productCount: 0, ledgerChosen: false, productChosen: false, isSales: true,
      stockShortage: false, ledgerFormOpen: false, productFormOpen: false, stockFormOpen: false,
    });
    const step = useFirstInvoiceTourStore.getState().lastStep;
    expect(step).toBeGreaterThan(1);
    useFirstInvoiceTourStore.getState().report(null);
    expect(useFirstInvoiceTourStore.getState().lastStep).toBe(step);
  });

  it('restarts on the currently reported step', () => {
    useFirstInvoiceTourStore.getState().start();
    useFirstInvoiceTourStore.getState().report({
      ledgerCount: 1, productCount: 0, ledgerChosen: false, productChosen: false, isSales: true,
      stockShortage: false, ledgerFormOpen: false, productFormOpen: false, stockFormOpen: false,
    });
    const step = useFirstInvoiceTourStore.getState().lastStep;
    expect(step).toBe(2);
    useFirstInvoiceTourStore.getState().start();
    expect(useFirstInvoiceTourStore.getState().lastStep).toBe(step);
  });
});

describe('lastStep across a reload', () => {
  const facts = {
    ledgerCount: 1, productCount: 1, ledgerChosen: true, productChosen: false, isSales: true,
    stockShortage: false, ledgerFormOpen: false, productFormOpen: false, stockFormOpen: false,
  };

  async function reloaded() {
    vi.resetModules();
    return (await import('./useFirstInvoiceTourStore')).useFirstInvoiceTourStore;
  }

  // The tests run in node, which has no sessionStorage.
  beforeEach(() => {
    const data = new Map<string, string>();
    vi.stubGlobal('sessionStorage', {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
      removeItem: (k: string) => void data.delete(k),
      clear: () => data.clear(),
    });
  });

  it('keeps the step the tab was on when the page reloads', async () => {
    useFirstInvoiceTourStore.getState().start();
    useFirstInvoiceTourStore.getState().report(facts);
    const step = useFirstInvoiceTourStore.getState().lastStep;
    expect(step).toBe(3);
    expect((await reloaded()).getState()).toMatchObject({ phase: 'running', lastStep: step });
  });

  it('persists the current step when the walkthrough is restarted', () => {
    useFirstInvoiceTourStore.getState().start();
    useFirstInvoiceTourStore.getState().report(facts);
    const step = useFirstInvoiceTourStore.getState().lastStep;
    expect(step).toBe(3);
    useFirstInvoiceTourStore.getState().start();
    expect(JSON.parse(sessionStorage.getItem('first_invoice_tour_last_step')!)).toEqual({
      owner: 'owner@example.invalid',
      step,
    });
  });

  it('starts at step 1 when facts are null', () => {
    useFirstInvoiceTourStore.getState().start();
    expect(useFirstInvoiceTourStore.getState().lastStep).toBe(1);
    expect(JSON.parse(sessionStorage.getItem('first_invoice_tour_last_step')!)).toEqual({
      owner: 'owner@example.invalid',
      step: 1,
    });
  });

  it('falls back to step 1 for another owner or a bad saved step', async () => {
    sessionStorage.setItem('first_invoice_tour_running_for', 'owner@example.invalid');
    sessionStorage.setItem('first_invoice_tour_last_step', JSON.stringify({ owner: 'other@example.invalid', step: 3 }));
    expect((await reloaded()).getState().lastStep).toBe(1);
    sessionStorage.setItem('first_invoice_tour_last_step', JSON.stringify({ owner: 'owner@example.invalid', step: 9 }));
    expect((await reloaded()).getState().lastStep).toBe(1);
  });

  it('forgets the step when the walkthrough is exited', async () => {
    useFirstInvoiceTourStore.getState().start();
    useFirstInvoiceTourStore.getState().report(facts);
    useFirstInvoiceTourStore.getState().exit();
    expect(sessionStorage.getItem('first_invoice_tour_last_step')).toBeNull();
    expect((await reloaded()).getState()).toMatchObject({ phase: 'idle', lastStep: 1 });
  });
});
