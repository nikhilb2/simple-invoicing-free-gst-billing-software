import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import ProductCombobox from './ProductCombobox';
import type { Product } from '../types/api';

const noop = () => undefined;
const fan = { id: 7, name: 'Ceiling Fan 1200mm', sku: 'CEILING-FAN-1200MM' } as unknown as Product;

describe('the picked item\'s label in the box (issue 1285)', () => {
  it('shows the name only, not the SKU: nothing runs out of room on a phone', () => {
    const html = renderToString(
      <ProductCombobox id="p" products={[fan]} value="7" onChange={noop} />,
    );
    const box = html.slice(html.indexOf('id="p"'), html.indexOf('/>') > 0 ? html.indexOf('/>') : undefined);
    expect(box).toContain('value="Ceiling Fan 1200mm"');
    expect(box).not.toContain('value="Ceiling Fan 1200mm (CEILING-FAN-1200MM)"');
  });

  it('keeps the SKU on the input\'s hover title, as "Name (SKU)"', () => {
    const html = renderToString(
      <ProductCombobox id="p" products={[fan]} value="7" onChange={noop} />,
    );
    expect(html).toContain('title="Ceiling Fan 1200mm (CEILING-FAN-1200MM)"');
  });

  it('has no hover title while nothing is picked', () => {
    const html = renderToString(<ProductCombobox id="p" products={[fan]} value="" onChange={noop} />);
    expect(html).not.toContain('title=');
  });
});
