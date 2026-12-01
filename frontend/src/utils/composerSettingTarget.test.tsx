import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { renderToString } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import TaxInclusiveToggle from '../components/TaxInclusiveToggle';
import { revealComposerSetting, SETTING_FOCUS_CLASS, SETTING_TARGET_CLASS } from './composerSettingTarget';

/** Just enough of an element to see what the helper does to it (tests run in Node, no DOM). */
function fakeElement() {
  const classes = new Set<string>();
  const listeners: Record<string, Array<() => void>> = {};
  return {
    classes,
    listeners,
    classList: { add: (n: string) => classes.add(n), remove: (n: string) => classes.delete(n) },
    offsetWidth: 0,
    scrollIntoView: vi.fn(),
    focus: vi.fn(),
    addEventListener: (type: string, fn: () => void) => { (listeners[type] ??= []).push(fn); },
    fire: (type: string) => (listeners[type] ?? []).splice(0).forEach((fn) => fn()),
  };
}

describe('revealComposerSetting', () => {
  it('centres the row smoothly, flashes it, and focuses the tick with a ring and no second scroll', () => {
    const row = fakeElement();
    const input = fakeElement();
    revealComposerSetting(row, input, false);
    expect(row.scrollIntoView).toHaveBeenCalledWith({ block: 'center', behavior: 'smooth' });
    expect(row.classes.has(SETTING_TARGET_CLASS)).toBe(true);
    expect(input.focus).toHaveBeenCalledWith(expect.objectContaining({ preventScroll: true }));
    expect(input.classes.has(SETTING_FOCUS_CLASS)).toBe(true);
  });

  it('removes the flash on animationend so a second tap flashes again, and the ring on blur', () => {
    const row = fakeElement();
    const input = fakeElement();
    revealComposerSetting(row, input, false);
    row.fire('animationend');
    expect(row.classes.has(SETTING_TARGET_CLASS)).toBe(false);
    revealComposerSetting(row, input, false);
    expect(row.classes.has(SETTING_TARGET_CLASS)).toBe(true);
    input.fire('blur');
    expect(input.classes.has(SETTING_FOCUS_CLASS)).toBe(false);
    expect(row.classes.has(SETTING_TARGET_CLASS)).toBe(true);
  });

  it('with reduced motion scrolls without smoothing and keeps the still ring until the tick blurs', () => {
    const row = fakeElement();
    const input = fakeElement();
    revealComposerSetting(row, input, true);
    expect(row.scrollIntoView).toHaveBeenCalledWith({ block: 'center', behavior: 'auto' });
    expect(row.classes.has(SETTING_TARGET_CLASS)).toBe(true);
    input.fire('blur');
    expect(row.classes.has(SETTING_TARGET_CLASS)).toBe(false);
  });
});

describe('TaxInclusiveToggle row', () => {
  it('gives the row an id and the caller class the helper and the CSS look for, with the tick id unchanged', () => {
    const html = renderToString(
      <TaxInclusiveToggle id="invoice-tax-inclusive" checked onChange={() => undefined} example={null} rowClassName="composer-setting-target" />,
    );
    expect(html).toContain('id="invoice-tax-inclusive-row"');
    expect(html).toContain('class="composer-setting-target"');
    expect(html).toContain('id="invoice-tax-inclusive"');
    expect(html).toContain('aria-describedby="invoice-tax-inclusive-hint"');
  });
});

describe('composer wiring and styles', () => {
  const read = (rel: string) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');

  it('Change on the Items header opens More options, then reveals the setting; Place of supply still focuses in place', () => {
    const page = read('../pages/invoices/InvoicesPageView.tsx');
    expect(page).toMatch(/openMoreOptions\(\);\s*setTaxInclusiveReveal\(/);
    expect(page).toContain("getElementById('invoice-tax-inclusive-row')");
    expect(page).toContain("setFocusTargetId('invoice-place-of-supply')");
    expect(page).toContain('rowClassName="composer-setting-target"');
  });

  it('styles the row without a new colour or animation, with room above the sticky bar', () => {
    const css = read('../styles.css');
    const rule = css.match(/\.composer-setting-target \{[^}]*\}/)?.[0] ?? '';
    expect(rule).toContain('padding: 8px 10px');
    expect(rule).toContain('margin: -8px -10px');
    expect(rule).toContain('border-radius: 12px');
    expect(rule).toContain('scroll-margin-bottom: 96px');
    expect(css).toMatch(/\.inline-check input\.is-target-focus \{\s*outline: 2px solid var\(--accent\);\s*outline-offset: 2px;/);
  });
});
