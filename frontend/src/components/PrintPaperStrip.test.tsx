import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { PdfPaper } from '../types/api';
import PaperSizePicker from './PaperSizePicker';
import PrintPaperStrip from './PrintPaperStrip';
import PrintTipsDialog from './PrintTipsDialog';

const strip = (paper: PdfPaper) =>
  renderToStaticMarkup(<PrintPaperStrip paper={paper} menuOpen={false} onOpenMenu={() => {}} />);

describe('PrintPaperStrip', () => {
  it.each([
    ['a4', 'A4'],
    ['a5', 'A5'],
    ['thermal80', '80 mm roll'],
    ['thermal58', '58 mm roll'],
  ] as const)('shows the %s paper by name with Change and Print tips', (paper, label) => {
    const html = strip(paper);
    expect(html).toContain(`Paper: <b class="print-paper-strip__paper">${label}</b>`);
    expect(html).toMatch(/<button[^>]*class="link-button"[^>]*>Change<\/button>/);
    expect(html).toMatch(/<button[^>]*class="link-button"[^>]*>Print tips<\/button>/);
  });

  it('has no hint line for A4', () => {
    expect(strip('a4')).not.toContain('print-paper-strip__hint');
  });

  it.each([
    ['a5', 'In the print window, set Paper size to A5 and Margins to None.', 'In print window: Paper size A5, Margins None.'],
    ['thermal80', 'pick your roll printer, set Paper size to 80 mm and Margins to None.', 'In print window: roll printer, 80 mm, Margins None.'],
    ['thermal58', 'pick your roll printer, set Paper size to 58 mm and Margins to None.', 'In print window: roll printer, 58 mm, Margins None.'],
  ] as const)('shows the long and the phone hint for %s', (paper, long, short) => {
    const html = strip(paper);
    expect(html).toContain(long);
    expect(html).toContain(short);
  });

  it('keeps the tips dialog closed until asked', () => {
    expect(strip('thermal80')).not.toContain('role="dialog"');
  });
});

describe('PrintTipsDialog', () => {
  const dialog = (paper: PdfPaper, openedInNewTab = false) =>
    renderToStaticMarkup(<PrintTipsDialog paper={paper} onClose={() => {}} openedInNewTab={openedInNewTab} />);

  it('lists the three steps for a roll and says the browser remembers the printer', () => {
    const html = dialog('thermal80');
    expect(html).toContain('<h2 id="print-tips-title" class="nav-panel__title">Print tips</h2>');
    expect(html).toContain('aria-label="Close print tips"');
    expect(html).toContain('pick your roll printer.');
    expect(html).toContain('<strong>Paper size:</strong> 80 mm.');
    expect(html).toContain('<strong>Margins:</strong> None. <strong>Scale:</strong> 100%.');
    expect(html.match(/<li>/g)).toHaveLength(3);
    expect(html).toContain('your browser remembers the last one.');
    expect(html).toContain('>Got it</button>');
  });

  it('says "your printer" and the paper size for A4 and A5', () => {
    expect(dialog('a5')).toContain('pick your printer.');
    expect(dialog('a5')).toContain('<strong>Paper size:</strong> A5.');
    expect(dialog('a4')).toContain('<strong>Paper size:</strong> A4.');
  });

  it('adds the phone step only when Print opened a new tab', () => {
    expect(dialog('a4')).not.toContain('opens in a new tab');
    const html = dialog('a4', true);
    expect(html).toContain('On a phone the PDF opens in a new tab. Use the browser menu → Print there.');
    expect(html.match(/<li>/g)).toHaveLength(4);
  });
});

describe('PaperSizePicker', () => {
  it('uses the same names as the strip and says the pick is for this view only', () => {
    const html = renderToStaticMarkup(<PaperSizePicker value="a4" onChange={() => {}} viewOf="invoice" />);
    for (const label of ['>A4<', '>A5<', '>80 mm roll<', '>58 mm roll<']) expect(html).toContain(label);
    expect(html).not.toContain('Thermal');
    expect(html).toContain('For this invoice view only. Set the default in Settings → Company.');
  });

  it('adds no note without a document kind, or inline on a report page', () => {
    expect(renderToStaticMarkup(<PaperSizePicker value="a4" onChange={() => {}} />)).not.toContain('view only');
    expect(renderToStaticMarkup(<PaperSizePicker value="a4" onChange={() => {}} viewOf="invoice" inline />)).not.toContain('view only');
  });
});
