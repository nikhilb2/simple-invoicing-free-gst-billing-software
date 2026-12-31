import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';
import BulkUpdateModal, { BulkUpdateEmpty, BulkUpdateRefusal, UnknownIdsNotice } from './BulkUpdateModal';

const noop = () => {};

function modal(productCount: number | null) {
  return renderToStaticMarkup(
    <BulkUpdateModal productCount={productCount} onClose={noop} onSaved={noop} onOpenImport={noop} />,
  );
}

describe('Bulk update dialog first line', () => {
  test('says it changes existing items, before the other hints, on every open', () => {
    for (const count of [5, null]) {
      const html = modal(count);
      const intro = '<strong>Change the price, HSN or stock of items already in your catalogue.</strong> To add new items, use Import.';
      expect(html).toContain(intro);
      expect(html.indexOf(intro)).toBeLessThan(html.indexOf('Edit the exported CSV'));
      expect(html).toContain('Download update CSV');
      expect(html).toContain('Preview changes');
    }
  });
});

describe('empty catalogue', () => {
  test('shows only the hint and Import items from CSV', () => {
    const html = modal(0);
    expect(html).toContain('<strong>Your catalogue has no items yet.</strong>');
    expect(html).toContain('To add items from your own sheet, use Import.');
    expect(html).toContain('class="button button--primary bulk-update__import-button"');
    expect(html).toContain('Import items from CSV');
    expect(html).not.toContain('Download update CSV');
    expect(html).not.toContain('type="file"');
    expect(html).not.toContain('Preview changes');
    expect(html).not.toContain('Change the price, HSN or stock');
  });

  test('its button is wired to onOpenImport', () => {
    const element = BulkUpdateEmpty({ onOpenImport: noop }) as { props: { children: { props: { onClick: unknown } }[] } };
    expect(element.props.children[1].props.onClick).toBe(noop);
  });
});

describe('refusals', () => {
  const importSheet = {
    code: 'bulk_update_import_sheet',
    message:
      'This looks like an import sheet: it has Item Name and Item Code columns. Bulk update only reads the file from Download update CSV. To add or change items from your own sheet, use Import.',
  };

  test('an import sheet is an alert with the columns in bold and a ghost Use Import instead button', () => {
    const html = renderToStaticMarkup(<BulkUpdateRefusal refusal={importSheet} onOpenImport={noop} />);
    expect(html).toContain('class="catalogue-import__alert" role="alert"');
    expect(html).toContain('<strong>Item Name</strong> and <strong>Item Code</strong> columns');
    expect(html).toContain('class="button button--ghost bulk-update__import-button"');
    expect(html).toContain('Use Import instead');
  });

  test('other unknown columns are an alert with no Import button', () => {
    const message =
      "These columns aren't in the update CSV: Category, MRP. Keep the column names from Download update CSV.";
    const html = renderToStaticMarkup(
      <BulkUpdateRefusal refusal={{ code: 'bulk_update_unknown_columns', message }} onOpenImport={noop} />,
    );
    expect(html).toContain('class="catalogue-import__alert" role="alert"');
    expect(html).toContain('Category, MRP');
    expect(html).not.toContain('Use Import instead');
  });

  test('an error without a code keeps the plain alert', () => {
    const html = renderToStaticMarkup(
      <BulkUpdateRefusal refusal={{ code: null, message: 'CSV must be 1 MB or smaller' }} onOpenImport={noop} />,
    );
    expect(html).toBe('<p role="alert">CSV must be 1 MB or smaller</p>');
  });
});

describe('unknown Product IDs summary', () => {
  test('counts the rows, plural', () => {
    const html = renderToStaticMarkup(<UnknownIdsNotice count={4} onOpenImport={noop} />);
    expect(html).toContain('role="alert"');
    expect(html).toContain('<strong>4 rows have a Product ID that isn&#x27;t in your catalogue.</strong>');
    expect(html).toContain('Bulk update can&#x27;t add new items. Add new items with Import, then download the update CSV again.');
    expect(html).toContain('Use Import instead');
    expect(html).toContain('button--ghost');
  });

  test('says 1 row has, singular', () => {
    const html = renderToStaticMarkup(<UnknownIdsNotice count={1} onOpenImport={noop} />);
    expect(html).toContain('<strong>1 row has a Product ID');
    expect(html).not.toContain('rows have');
  });
});
