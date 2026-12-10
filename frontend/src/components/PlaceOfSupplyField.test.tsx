import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';
import PlaceOfSupplyField from './PlaceOfSupplyField';

describe('PlaceOfSupplyField hint, issue 1463', () => {
  test('shows the hint as a field-hint under the select, tied to it for screen readers', () => {
    const html = renderToStaticMarkup(
      <PlaceOfSupplyField id="invoice-place-of-supply" value="29" onChange={() => {}} hint="Same as your last bill for this customer." />,
    );
    expect(html).toContain('aria-describedby="invoice-place-of-supply-hint"');
    expect(html).toContain('<p id="invoice-place-of-supply-hint" class="field-hint">Same as your last bill for this customer.</p>');
    expect(html.indexOf('</select>')).toBeLessThan(html.indexOf('field-hint'));
  });

  test('no hint, no describedby', () => {
    const html = renderToStaticMarkup(<PlaceOfSupplyField id="invoice-place-of-supply" value="29" onChange={() => {}} />);
    expect(html).not.toContain('field-hint');
    expect(html).not.toContain('aria-describedby');
  });
});
