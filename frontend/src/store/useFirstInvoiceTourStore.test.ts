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
  useFirstInvoiceTourStore.setState({ phase: 'idle', owner: null });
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
    useFirstInvoiceTourStore.getState().start();
    expect(useFirstInvoiceTourStore.getState().lastStep).toBe(1);
  });
});
