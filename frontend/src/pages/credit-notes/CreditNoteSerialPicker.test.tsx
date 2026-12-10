import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CreditNoteSerialList } from './CreditNoteSerialPicker';
import type { CreditSerialRow } from '../../utils/creditNoteSerials';

const rows: CreditSerialRow[] = [
  { serialNumber: 'DEMO-IMEI-0003', tickable: false, detail: 'Returned on CN-2026-002' },
  { serialNumber: 'DEMO-IMEI-0004', tickable: true, detail: null },
  { serialNumber: 'DEMO-IMEI-0005', tickable: true, detail: null },
  { serialNumber: 'DEMO-IMEI-0006', tickable: false, detail: 'Now sold on INV-2026-009' },
];

function render(props: Partial<Parameters<typeof CreditNoteSerialList>[0]> = {}) {
  return renderToStaticMarkup(
    <CreditNoteSerialList
      idPrefix="credit-line-serials-0"
      state="ready"
      rows={rows}
      picked={[]}
      error={null}
      onToggle={() => {}}
      onRetry={() => {}}
      {...props}
    />,
  );
}

describe('CreditNoteSerialList (issue 1603)', () => {
  it('names the group with a legend and counts only the tickable serials', () => {
    const html = render({ picked: ['DEMO-IMEI-0004'] });
    expect(html).toContain('<fieldset class="credit-serials" id="credit-line-serials-0" tabindex="-1"><legend class="credit-serials__legend">Which ones are coming back?</legend>');
    expect(html).toContain('1 of 2 ticked');
  });

  it('disables returned and sold-again units with the reason beside them', () => {
    const html = render();
    expect(html).toMatch(/<label class="serial-picker__row is-disabled"><input type="checkbox" disabled=""\/><span class="serial-picker__number">DEMO-IMEI-0003<\/span><span class="serial-picker__meta">Returned on CN-2026-002<\/span>/);
    expect(html).toMatch(/<label class="serial-picker__row is-disabled"><input type="checkbox" disabled=""\/><span class="serial-picker__number">DEMO-IMEI-0006<\/span><span class="serial-picker__meta">Now sold on INV-2026-009<\/span>/);
    expect(html).toContain('<label class="serial-picker__row"><input type="checkbox" id="credit-line-serials-0-first"/><span class="serial-picker__number">DEMO-IMEI-0004</span></label>');
  });

  it('marks a ticked row and swaps the amber hint for the muted one', () => {
    const none = render();
    expect(none).toContain('<p class="serial-line__message">Tick at least one to include it in this note. Credit qty follows what you tick.</p>');

    const ticked = render({ picked: ['DEMO-IMEI-0005'] });
    expect(ticked).toContain('<label class="serial-picker__row is-picked"><input type="checkbox" checked=""/><span class="serial-picker__number">DEMO-IMEI-0005</span>');
    expect(ticked).toContain('<p class="credit-serials__hint">Credit qty follows what you tick.</p>');
    expect(ticked).not.toContain('Tick at least one');
  });

  it('says when every unit on the bill has already been returned', () => {
    const html = render({ rows: [rows[0]] });
    expect(html).toContain('Every unit on this bill has already been returned.');
    expect(html).not.toContain('Tick at least one');
    expect(html).toContain('0 of 0 ticked');
  });

  it('offers Try again when the list could not load, and lists nothing', () => {
    const html = render({ state: 'error' });
    expect(html).toContain("Couldn&#x27;t load the serial numbers for this item.");
    expect(html).toContain('<button type="button" class="link-button">Try again</button>');
    expect(html).not.toContain('serial-picker__list');
    expect(html).not.toContain('ticked');
  });

  it('puts a refusal under the list as an alert the list points at', () => {
    const html = render({ error: 'DEMO-IMEI-0004 can\'t be returned: it was already returned on another note. The list is updated; tick the ones coming back.' });
    expect(html).toContain('<ul id="credit-line-serials-0-list" class="serial-picker__list credit-serials__list" tabindex="-1" aria-describedby="credit-line-serials-0-error">');
    expect(html).toContain('<p class="field-error credit-serials__error" id="credit-line-serials-0-error" role="alert">DEMO-IMEI-0004 can&#x27;t be returned');
    // The refusal stands in for the hint, so the two never stack.
    expect(html).not.toContain('Tick at least one');
    expect(html).not.toContain('serial-line__message');
  });
});

describe('CreditNoteSerialList on a supplier note (issue 1608)', () => {
  const supplierRows: CreditSerialRow[] = [
    { serialNumber: 'DEMO-IMEI-0001', tickable: true, detail: null },
    { serialNumber: 'DEMO-IMEI-0002', tickable: false, detail: 'Now sold on INV-2026-009' },
    { serialNumber: 'DEMO-IMEI-0003', tickable: false, detail: 'Sent back on DN-2026-001' },
  ];

  it('asks which ones are going back to the supplier and keeps the same classes', () => {
    const html = render({ direction: 'inward', rows: supplierRows, picked: ['DEMO-IMEI-0001'] });
    expect(html).toContain('<legend class="credit-serials__legend">Which ones are going back to the supplier?</legend>');
    expect(html).toContain('1 of 1 ticked');
    expect(html).toMatch(/<label class="serial-picker__row is-disabled"><input type="checkbox" disabled=""\/><span class="serial-picker__number">DEMO-IMEI-0002<\/span><span class="serial-picker__meta">Now sold on INV-2026-009<\/span>/);
    expect(html).toMatch(/<span class="serial-picker__meta">Sent back on DN-2026-001<\/span>/);
    expect(html).toContain('<p class="credit-serials__hint">Credit qty follows what you tick.</p>');
  });

  it('shows the amber hint while nothing is ticked', () => {
    const html = render({ direction: 'inward', rows: supplierRows });
    expect(html).toContain('<p class="serial-line__message">Tick at least one to include it in this note. Credit qty follows what you tick.</p>');
  });

  it('says none can go back when every unit is gone', () => {
    const html = render({ direction: 'inward', rows: supplierRows.slice(1) });
    expect(html).toContain('None of the units on this bill can go back to the supplier.');
    expect(html).not.toContain('already been returned');
    expect(html).toContain('0 of 0 ticked');
  });
});
