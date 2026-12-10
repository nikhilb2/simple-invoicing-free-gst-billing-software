import { renderToString } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom/server';
import { describe, expect, test } from 'vitest';
import { EwayBillValidationMessage } from './EwayBillValidationMessage';

describe('EwayBillValidationMessage', () => {
  test('links the missing item to its encoded Catalogue search and closes the form', () => {
    const html = renderToString(
      <StaticRouter location="/eway-bill">
        <EwayBillValidationMessage
          error={{
            field: 'item_7_hsn',
            message: 'Loose Fittings has no HSN code. Add it in Catalogue',
            product_name: 'Loose Fittings',
          }}
          onClose={() => undefined}
        />
      </StaticRouter>,
    );

    expect(html).toContain('Loose Fittings');
    expect(html).toContain('has no HSN code. Add it in');
    expect(html).toContain('href="/catalogue?q=Loose%20Fittings"');
    expect(html).toContain('class="link-button eway-bill-validation-message__catalogue-link"');
    expect(html).toContain('>Catalogue</a>');
  });

  test('keeps other validation messages as plain text', () => {
    const html = renderToString(
      <StaticRouter location="/eway-bill">
        <EwayBillValidationMessage
          error={{ field: 'item_7_hsn', message: 'HSN must be 4, 6 or 8 digits.' }}
          onClose={() => undefined}
        />
      </StaticRouter>,
    );

    expect(html).toContain('HSN must be 4, 6 or 8 digits.');
    expect(html).not.toContain('<a ');
  });
});
