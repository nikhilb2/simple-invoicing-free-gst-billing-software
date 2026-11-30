import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test, vi } from 'vitest';
import { BillsDueToRepeatList, type RepeatBusy } from './BillsDueToRepeat';
import type { DueToRepeat, InvoiceRepeat } from '../types/api';

function row(overrides: Partial<InvoiceRepeat>): InvoiceRepeat {
  return {
    id: 2,
    invoice_number: 'INV-2026-002',
    ledger_name: 'Mehta Associates',
    total_amount: 17700,
    repeat_day: 1,
    repeat_until: null,
    repeat_next_date: '2026-12-01',
    ...overrides,
  };
}

function render(due: DueToRepeat | undefined, { busy = null, showAll = false }: { busy?: RepeatBusy; showAll?: boolean } = {}) {
  return renderToStaticMarkup(
    <BillsDueToRepeatList
      due={due}
      currencyCode="INR"
      busy={busy}
      showAll={showAll}
      onShowAll={vi.fn()}
      onCreate={vi.fn()}
      onSkip={vi.fn()}
      onStop={vi.fn()}
    />,
  );
}

const twoDue: DueToRepeat = {
  as_of_date: '2026-12-05',
  items: [
    row({}),
    row({ id: 3, invoice_number: 'INV-2026-003', ledger_name: 'Kumar Clinic', total_amount: 2950, repeat_day: 5, repeat_next_date: '2026-12-05' }),
  ],
};

describe('Bills due to repeat card', () => {
  test('renders nothing while loading, on an error, or with nothing due', () => {
    expect(render(undefined)).toBe('');
    expect(render({ as_of_date: '2026-12-05', items: [] })).toBe('');
  });

  test('is a labelled panel with the count and the note', () => {
    const html = render(twoDue);
    expect(html).toContain('id="bills-due-to-repeat"');
    expect(html).toContain('aria-labelledby="bills-due-to-repeat-title"');
    expect(html).toContain('id="bills-due-to-repeat-title"');
    expect(html).toMatch(/class="panel bills-due"/);
    expect(html).toContain('Bills due to repeat (2)');
    expect(html).toContain('Check each bill and tap Create. Nothing is made on its own.');
  });

  test('shows each bill with its month, source, total and day, and says when it was due', () => {
    const html = render(twoDue);
    expect(html).toContain('Mehta Associates');
    expect(html).toContain('December bill · copy of INV-2026-002 · ₹17,700.00 · every month on the 1st');
    expect(html).toContain('December bill · copy of INV-2026-003 · ₹2,950.00 · every month on the 5th');
    expect(html).toMatch(/bills-due__when--late">Due since 1 Dec</);
    expect(html).toMatch(/bills-due__when--today">Due today</);
  });

  test('names the customer in every action', () => {
    const html = render(twoDue);
    expect(html).toContain('aria-label="Create December bill for Mehta Associates"');
    expect(html).toContain('aria-label="Skip December for Mehta Associates"');
    expect(html).toContain('aria-label="Stop repeating the bill for Mehta Associates"');
    expect(html).toMatch(/class="button button--primary bills-due__create"[^>]*>Create bill</);
    expect(html).toMatch(/class="link-button link-button--tap"[^>]*>Skip December</);
    expect(html).toMatch(/class="link-button link-button--tap"[^>]*>Stop repeating</);
  });

  test('shows five, then Show all', () => {
    const many: DueToRepeat = {
      as_of_date: '2026-12-05',
      items: Array.from({ length: 8 }, (_, index) => row({ id: index + 10, ledger_name: `Customer ${index + 1}` })),
    };
    const html = render(many);
    expect(html.match(/data-testid="bill-due-row"/g)).toHaveLength(5);
    expect(html).toContain('Show all 8');
    const all = render(many, { showAll: true });
    expect(all.match(/data-testid="bill-due-row"/g)).toHaveLength(8);
    expect(all).not.toContain('Show all');
  });

  test('marks the tapped action busy and holds the row’s other actions', () => {
    const html = render(twoDue, { busy: { id: 2, action: 'skip' } });
    expect(html).toMatch(/class="link-button link-button--tap is-busy" aria-label="Skip December for Mehta Associates" aria-busy="true" disabled=""/);
    expect(html).toMatch(/aria-label="Create December bill for Mehta Associates" disabled=""/);
    // The other row is untouched.
    expect(html).not.toMatch(/aria-label="Create December bill for Kumar Clinic" disabled=""/);
  });
});
