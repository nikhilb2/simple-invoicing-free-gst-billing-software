import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test, vi } from 'vitest';
import RepeatControl from './RepeatControl';

function render(props: Partial<Parameters<typeof RepeatControl>[0]> = {}) {
  return renderToStaticMarkup(
    <RepeatControl
      checked={false}
      serialLines={false}
      day={1}
      until=""
      untilMin="2026-11-30"
      untilError={null}
      onCheckedChange={vi.fn()}
      onDayChange={vi.fn()}
      onUntilChange={vi.fn()}
      {...props}
    />,
  );
}

describe('RepeatControl', () => {
  test('starts unticked, with the hint linked to the box', () => {
    const html = render();
    expect(html).toMatch(/<label class="inline-check composer-repeat__check" for="invoice-repeat">/);
    expect(html).toMatch(/<input id="invoice-repeat" type="checkbox" aria-describedby="invoice-repeat-hint"\/>/);
    expect(html).toContain('Repeat this bill every month');
    expect(html).toContain('id="invoice-repeat-hint" class="field-hint');
    expect(html).toContain('Each month it shows under “Bills due to repeat” in Invoice Feed. You check it and tap Create. Nothing is made on its own.');
    expect(html).not.toContain('invoice-repeat-day');
  });

  test('ticked: Repeat on and Stop after, both labelled', () => {
    const html = render({ checked: true, day: 31 });
    expect(html).toContain('class="field-grid composer-repeat__fields"');
    expect(html).toContain('<label for="invoice-repeat-day">Repeat on</label>');
    expect(html).toContain('<label for="invoice-repeat-until">Stop after (optional)</label>');
    expect(html).toMatch(/<option value="31" selected="">Last day of the month<\/option>/);
    expect(html).toContain('<option value="1">1st of every month</option>');
    expect(html).toContain('Leave empty to keep repeating.');
    expect(html).toMatch(/id="invoice-repeat-until"[^>]*type="date"[^>]*value=""/);
  });

  test('shows the stop-date error under the field', () => {
    const html = render({ checked: true, until: '2026-11-01', untilError: 'Pick a date after the bill date.' });
    expect(html).toContain('aria-invalid="true"');
    expect(html).toMatch(/<p id="invoice-repeat-until-error" class="field-error field-error--block" role="alert"[^>]*>Pick a date after the bill date.<\/p>/);
  });

  test('is disabled, unticked and says why on a bill with serial-numbered items', () => {
    const html = render({ checked: true, serialLines: true });
    expect(html).toMatch(/<input id="invoice-repeat" type="checkbox" disabled="" aria-describedby="invoice-repeat-hint"\/>/);
    expect(html).toContain('Not for bills with serial-numbered items. Each unit needs its own serial.');
    expect(html).not.toContain('invoice-repeat-day');
  });
});
