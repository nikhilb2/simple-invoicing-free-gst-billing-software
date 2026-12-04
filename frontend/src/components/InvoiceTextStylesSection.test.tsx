import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { InvoiceDesign, InvoiceTextStyles } from '../types/api';
import InvoiceTextStylesSection, { STANDARD_TEXT_STYLES_NOTE } from './InvoiceTextStylesSection';
import { EMPTY_TEXT_STYLES, TEXT_COLOURS, withPartValue } from '../utils/invoiceTextStyles';
import { accentInfo } from '../utils/invoiceDesign';

const RED = TEXT_COLOURS.find((c) => c.value === 'red')!.hex;

const render = (design: InvoiceDesign = 'modern', value: InvoiceTextStyles = EMPTY_TEXT_STYLES, accent: 'blue' | 'maroon' = 'blue') =>
  renderToStaticMarkup(<InvoiceTextStylesSection design={design} accent={accent} value={value} onChange={() => {}} />);

const unescape = (html: string) => html.replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&');

describe('InvoiceTextStylesSection', () => {
  it("has Naina's headings, parts and hint in order", () => {
    const html = unescape(render());
    const order = [
      'Highlight text on your bills',
      'Make one part of every bill stand out. Applies to all bills of this business.',
      'Serial / IMEI numbers', 'Item description', 'Item name',
      "Reset to the design's look",
      'Font for the whole bill',
      'Both fonts print ₹ and Hindi correctly on every PDF.',
    ];
    let at = -1;
    for (const text of order) {
      const next = html.indexOf(text, at + 1);
      expect(next, text).toBeGreaterThan(at);
      at = next;
    }
  });

  it('gives each part Bold and Italic, and the description Underline too', () => {
    const html = render();
    expect(html.match(/aria-label="Bold"/g)).toHaveLength(3);
    expect(html.match(/aria-label="Italic"/g)).toHaveLength(3);
    expect(html.match(/aria-label="Underline"/g)).toHaveLength(1);
    expect(html).toMatch(/role="group" aria-label="Item description style"/);
  });

  it('offers 4 colours for serials and item name and 6 for the description', () => {
    const html = render();
    const group = (label: string) => html.split(`aria-label="${label} colour"`)[1].split('</div>')[0];
    const names = (label: string) => [...group(label).matchAll(/aria-label="([^"]+)"/g)].map((m) => m[1]);
    expect(names('Serial / IMEI numbers')).toEqual(['Black', 'Design colour', 'Red', 'Green']);
    expect(names('Item name')).toEqual(['Black', 'Design colour', 'Red', 'Green']);
    expect(names('Item description')).toEqual(['Black', 'Grey', 'Design colour', 'Red', 'Green', 'Blue']);
  });

  it("shows the design's own look as the default", () => {
    const html = render('modern');
    expect(html).toContain('Colour: Black (default)');
    expect(html).toContain('Colour: Grey (default)'); // Modern prints descriptions in grey
    expect(html).toMatch(/aria-pressed="true"[^>]*aria-label="Bold"/); // the item name is bold
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(1);
    expect(html).toMatch(/aria-checked="true"[^>]*>Smaller</);
  });

  it('marks a chosen style as pressed and names the colour', () => {
    let value = withPartValue(EMPTY_TEXT_STYLES, 'modern', 'serials', 'bold', true);
    value = withPartValue(value, 'modern', 'serials', 'colour', 'red');
    const html = render('modern', value);
    expect(html).toContain('Colour: Red<');
    expect(html).toMatch(/aria-checked="true"[^>]*aria-label="Red"/);
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(2);
    // The preview shows the serials bold and red.
    expect(html).toMatch(new RegExp(`font-weight:700;[^"]*color:${RED}[^>]*>IMEI/SN: 861234567890123`));
  });

  it("draws Design colour in Modern's accent and hides it in Classic", () => {
    expect(render('modern', EMPTY_TEXT_STYLES, 'maroon')).toContain(`background:${accentInfo('maroon').hex}`);
    const classic = render('classic');
    expect(classic).not.toContain('Design colour');
    expect(classic).toMatch(/aria-pressed="true"[^>]*aria-label="Italic"/); // Classic's description is italic
  });

  it('has 44px tap targets for every toggle and swatch', () => {
    const html = render();
    expect(html.match(/invoice-text-styles__toggle /g)).toHaveLength(7);
    expect(html.match(/invoice-text-styles__swatch( |")/g)).toHaveLength(14);
  });

  it('selects the font, Noto Sans by default', () => {
    expect(render()).toMatch(/<option value="sans" selected="">Clean \(Noto Sans\) · default<\/option><option value="serif">Classic \(Noto Serif\)<\/option>/);
    expect(render('modern', { ...EMPTY_TEXT_STYLES, font: 'serif' })).toMatch(/<option value="serif" selected="">/);
  });

  it('shows one line instead for Standard', () => {
    const html = render('standard');
    expect(html).toContain(STANDARD_TEXT_STYLES_NOTE.replace('’', '’'));
    expect(html).not.toContain('Highlight text');
    expect(html).not.toContain('<select');
  });
});
