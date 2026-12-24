import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import BOMConfigModal from './BOMConfigModal';

/* #1914. The modal loads its data in an effect, so static markup shows the
   loading state. The rest of the on-screen wording is read from the source. */

const source = readFileSync(
  fileURLToPath(new URL('./BOMConfigModal.tsx', import.meta.url)),
  'utf8',
);

describe('the parts editor wording', () => {
  it('opens as Parts and loads parts, with a Close parts button', () => {
    const html = renderToStaticMarkup(
      <BOMConfigModal productId={1} productName="Steel chair" onClose={() => undefined} />,
    );
    expect(html).toContain('<p class="eyebrow">Parts</p>');
    expect(html).toContain('Loading parts…');
    expect(html).toContain('aria-label="Close parts"');
    expect(html).not.toContain('Bill of Materials');
    expect(html).not.toContain('components');
  });

  it('uses part wording for adding, removing, errors and the footer', () => {
    for (const text of [
      'Add a part',
      '>Part</label>',
      'Qty for one',
      "adding ? 'Adding…' : 'Add part'",
      'No parts yet. Pick the first part above.',
      'Remove ${c.component_name} from parts',
      "Couldn't load parts. Try again.",
      "Couldn't add this part. Try again.",
      "Couldn't remove this part. Try again.",
      'Part added.',
      'Part removed.',
      'Parts cost for one:',
    ]) {
      expect(source).toContain(text);
    }
  });

  it('keeps the old words out of what the user sees', () => {
    for (const text of [
      'Bill of Materials',
      'Close bill of materials',
      'Loading components',
      'Add component',
      'Component product',
      'Quantity required',
      'No components defined yet',
      'from BOM',
      'Unable to load BOM data',
      'Unable to add component',
      'Unable to remove component',
      'Component added.',
      'Component removed.',
      'Estimated material cost per unit',
    ]) {
      expect(source).not.toContain(text);
    }
  });
});
