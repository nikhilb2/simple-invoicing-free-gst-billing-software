import { renderToStaticMarkup } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom/server';
import { describe, expect, test } from 'vitest';
import Gstr1MissingHsnPanel from './Gstr1MissingHsnPanel';
import type { MissingHsnExportItem } from '../utils/gstr1MissingHsn';

function item(index: number, itemName = `Product ${index}`): MissingHsnExportItem {
  return {
    key: `product:${index}`,
    productId: index,
    itemName,
    invoiceNumbers: ['INV-2026-001', 'INV-2026-002'],
  };
}

function render(items: MissingHsnExportItem[], showAll = false, otherBlockingErrors = false) {
  return renderToStaticMarkup(
    <StaticRouter location="/gstr1">
      <Gstr1MissingHsnPanel
        items={items}
        otherBlockingErrors={otherBlockingErrors}
        showAll={showAll}
        checking={false}
        onToggleShowAll={() => undefined}
        onCheckAgain={() => undefined}
      />
    </StaticRouter>,
  );
}

describe('Gstr1MissingHsnPanel', () => {
  test('shows the singular heading and item link for one product', () => {
    const html = render([item(1)]);
    expect(html).toContain('Add HSN/SAC to 1 item before exporting');
    expect(html).toContain('href="/catalogue?product_id=1"');
    expect(html).toContain('aria-label="Edit Product 1 (opens in a new tab)"');
    expect(html).not.toContain('Show all');
  });

  test('explains when additional validation errors also block export', () => {
    const html = render([item(1)], false, true);
    expect(html).toContain('Other problems also block the export. After the HSN/SAC codes, press Back and run Validate.');
  });

  test('shows five rows and no expansion control for exactly five items', () => {
    const html = render(Array.from({ length: 5 }, (_, index) => item(index + 1)));
    expect(html).toContain('Add HSN/SAC to 5 items before exporting');
    expect((html.match(/class="gstr1-missing-hsn-row"/g) || []).length).toBe(5);
    expect(html).not.toContain('Show all');
  });

  test('shows five rows and an accessible expansion control for seven items', () => {
    const items = Array.from({ length: 7 }, (_, index) => item(index + 1));
    const collapsed = render(items);
    expect((collapsed.match(/class="gstr1-missing-hsn-row"/g) || []).length).toBe(5);
    expect(collapsed).toContain('aria-expanded="false"');
    expect(collapsed).toContain('Show all 7 items');

    const expanded = render(items, true);
    expect((expanded.match(/class="gstr1-missing-hsn-row"/g) || []).length).toBe(7);
    expect(expanded).toContain('aria-expanded="true"');
    expect(expanded).toContain('Show fewer items');
  });

  test('shows at most six bill numbers and states how many more', () => {
    const longBillList = item(8);
    longBillList.invoiceNumbers = Array.from({ length: 10 }, (_, index) => `INV-2026-${String(index + 1).padStart(3, '0')}`);
    const html = render([longBillList]);

    expect(html).toContain('INV-2026-001, INV-2026-002, INV-2026-003, INV-2026-004, INV-2026-005, INV-2026-006 and 4 more');
    expect(html).not.toContain('INV-2026-007');
  });

  test('shows productless descriptions without a dead Catalogue link', () => {
    const productless: MissingHsnExportItem = {
      key: 'name:custom description',
      productId: null,
      itemName: 'Custom description',
      invoiceNumbers: ['INV-2026-001'],
    };
    const html = render([productless]);

    expect(html).toContain('Custom description');
    expect(html).not.toContain('/catalogue?product_id=');
  });

  test('keeps the full long name in title and accessible name while clipping visual text', () => {
    const longName = 'A very long industrial component name (special boxed production series)';
    const html = render([item(9, longName)]);
    expect(html).toContain(`title="${longName}"`);
    expect(html).toContain(`aria-label="Edit ${longName} (opens in a new tab)"`);
    expect(html).toContain('class="gstr1-missing-hsn-row__name"');
    expect(html).toContain(`<span class="gstr1-missing-hsn-item-text">${longName}</span>`);
  });

  test('keeps the check action disabled and labelled while a check is running', () => {
    const html = renderToStaticMarkup(
      <StaticRouter location="/gstr1">
        <Gstr1MissingHsnPanel
          items={[item(1)]}
          showAll={false}
          checking
          onToggleShowAll={() => undefined}
          onCheckAgain={() => undefined}
        />
      </StaticRouter>,
    );
    expect(html).toContain('Checking…');
    expect(html).toContain('disabled=""');
  });

  test('marks a bill with a credit note and explains the way out once', () => {
    const withNotes = item(1);
    withNotes.invoiceNumbers = ['INV-2026-007', 'INV-2026-008'];
    withNotes.creditNotes = { 'INV-2026-008': ['CN-2026-003', 'CN-2026-005'] };
    const html = render([withNotes, { ...item(2), creditNotes: { 'INV-2026-008': ['CN-2026-003', 'CN-2026-005'] } }]);

    expect(html).toContain('INV-2026-007, INV-2026-008 (credit note)');
    expect(html).not.toContain('INV-2026-007 (credit note)');
    expect(html).toContain("A bill with a credit note can&#x27;t be saved until the credit note is cancelled");
    expect((html.match(/INV-2026-008: credit notes CN-2026-003, CN-2026-005/g) || []).length).toBe(1);
    expect(html).toContain('Open Credit / Debit Notes and cancel the credit note.');
    expect(html).toContain('Open the bill and save it again.');
    expect(html).toContain('Make the credit note again with the same date. It gets a new number.');
    expect(html).toContain('Then press Check again.');
    expect(html.indexOf('Then open each bill and save it again.')).toBeLessThan(html.indexOf('gstr1-missing-hsn-credit'));
    expect(html.indexOf('Then press Check again.')).toBeLessThan(html.indexOf('Check again</button>'));
  });

  test('uses the singular for one credit note', () => {
    const one = item(1);
    one.creditNotes = { 'INV-2026-001': ['CN-2026-003'] };
    expect(render([one])).toContain('INV-2026-001: credit note CN-2026-003');
  });

  test('has no credit-note box when no bill has a credit note', () => {
    const html = render([item(1)]);
    expect(html).not.toContain('gstr1-missing-hsn-credit');
    expect(html).not.toContain('(credit note)');
  });

  test('lists at most six credit-note bills and then says how many more', () => {
    const bills = Array.from({ length: 7 }, (_, index) => `INV-2026-00${index + 1}`);
    const seven = item(1);
    seven.invoiceNumbers = bills;
    seven.creditNotes = Object.fromEntries(bills.map((bill, index) => [bill, [`CN-2026-00${index + 1}`]]));
    const html = render([seven]);

    expect((html.match(/: credit note CN-/g) || []).length).toBe(6);
    expect(html).toContain('and 1 more</li>');
    expect(html).not.toContain('INV-2026-007: credit note');
  });

  describe('a credit note on a bill from an earlier month (issue 1690)', () => {
    function earlierBillItem(): MissingHsnExportItem {
      return {
        key: 'product:7',
        productId: 7,
        itemName: 'Zip Folder',
        invoiceNumbers: ['INV-2026-003'],
        earlierBills: {
          'INV-2026-003': { billDate: '2026-10-15', creditNotes: [{ number: 'CN-2026-001', date: '2026-11-10' }] },
        },
      };
    }

    test('names the item, the bill with its date and the note with its date, and keeps the note date in step 3', () => {
      const html = render([earlierBillItem()]);

      expect(html).toContain('Add HSN/SAC to 1 item before exporting');
      expect(html).toContain('Open each item and save its HSN/SAC code.');
      expect(html).toContain('href="/catalogue?product_id=7"');
      expect(html).toContain('target="_blank"');
      expect(html).toContain('INV-2026-003 (credit note, bill dated 15 Oct 2026)');
      expect(html).toContain("A bill with a credit note can&#x27;t be saved until the credit note is cancelled");
      expect(html).toContain(
        '<li>INV-2026-003 (October 2026, before this return): credit note CN-2026-001, dated 10 Nov 2026</li>',
      );
      expect(html).toContain('Open Credit / Debit Notes and cancel the credit note.');
      expect(html).toContain('Open the bill and save it again.');
      expect(html).toContain(
        '<li>Make the credit note again with the same date, 10 Nov 2026, so it stays in this return. It gets a new number.</li>',
      );
      expect(html).not.toContain('Make the credit note again with the same date. It gets a new number.');
      expect(html).not.toContain('Other problems also block the export');
      expect(html).toContain('Check again</button>');
    });

    test('shows the other-problems line when another problem also blocks the export', () => {
      expect(render([earlierBillItem()], false, true)).toContain('Other problems also block the export.');
    });

    test('lists a bill once when two of its items are on the same note', () => {
      const other = { ...earlierBillItem(), key: 'product:8', productId: 8, itemName: 'Gel Pen' };
      const html = render([earlierBillItem(), other]);
      expect((html.match(/before this return\): credit note CN-2026-001/g) || []).length).toBe(1);
    });

    test('asks for each note\'s own date when this month\'s bills also have notes', () => {
      const sameMonth = item(2);
      sameMonth.creditNotes = { 'INV-2026-001': ['CN-2026-004'] };
      const html = render([earlierBillItem(), sameMonth]);

      expect(html).toContain('<li>INV-2026-001: credit note CN-2026-004</li>');
      expect(html).toContain('INV-2026-003 (October 2026, before this return): credit note CN-2026-001, dated 10 Nov 2026');
      expect(html).toContain('Make each credit note again with the date it had, so it stays in this return.');
    });
  });
});
