import { renderToString } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// renderToString reads a store's initial state, so the stores are stood in for here.
const tour = vi.hoisted(() => ({ phase: 'idle', owner: null as string | null, lastStep: 1, exit: () => undefined }));
const auth = vi.hoisted(() => ({ userEmail: 'new@example.com' as string | null }));
vi.mock('../store/useFirstInvoiceTourStore', () => ({
  useFirstInvoiceTourStore: (select: (state: typeof tour) => unknown) => select(tour),
}));
vi.mock('../store/useAuthStore', () => ({
  useAuthStore: (select: (state: typeof auth) => unknown) => select(auth),
}));

import { TourPausedStrip } from './FirstInvoiceTourCoach';

function render(path: string): string {
  return renderToString(
    <MemoryRouter initialEntries={[path]}>
      <TourPausedStrip />
    </MemoryRouter>,
  );
}

function running(lastStep = 1) {
  tour.phase = 'running';
  tour.owner = 'new@example.com';
  tour.lastStep = lastStep;
}

describe('TourPausedStrip', () => {
  beforeEach(() => {
    tour.phase = 'idle';
    tour.owner = null;
    tour.lastStep = 1;
  });

  it('shows the paused strip off the invoice page while the walkthrough runs', () => {
    running(3);
    const html = render('/settings/company');
    expect(html).toContain('tour-coach tour-coach--strip');
    expect(html).toContain('aria-label="First invoice walkthrough"');
    expect(html).not.toContain('aria-live');
    expect(html).toContain('Step 3 of 3 · Walkthrough paused');
    expect(html).toContain('Your invoice is waiting');
    expect(html).toContain('You left the invoice page. Carry on whenever you&#x27;re ready.');
    expect(html).toContain('>Finish your first bill</button>');
    expect(html).toContain('>Exit walkthrough</button>');
    expect(html).not.toContain('tour-coach__dot');
  });

  it('does not show on the invoice page', () => {
    running();
    expect(render('/invoices')).toBe('');
  });

  it("does not show when the walkthrough is not running or is someone else's", () => {
    expect(render('/marketplace')).toBe('');
    tour.phase = 'running';
    tour.owner = 'other@example.com';
    expect(render('/marketplace')).toBe('');
  });
});
