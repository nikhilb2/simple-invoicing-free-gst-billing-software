import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { EmptyOrFirstBill } from './FirstBillEmptyState';
import {
  CHALLANS_EMPTY_NO_CHALLANS,
  DUES_EMPTY_FILTERED,
  FEED_EMPTY_NO_INVOICES,
  LIST_EMPTY_FILTERED,
} from '../utils/salesEmptyMessages';
import { isFirstRun } from '../utils/getStarted';

function render(hasInvoice: boolean | undefined, message: string) {
  return renderToStaticMarkup(
    <EmptyOrFirstBill firstRun={isFirstRun(hasInvoice)} onFinish={() => {}} message={message} />,
  );
}

// Dues and Delivery Challans (and the Feed) render their empty list through this
// component with their own message (#1584).
describe.each([
  ['Dues', DUES_EMPTY_FILTERED],
  ['Delivery Challans', CHALLANS_EMPTY_NO_CHALLANS],
  ['Invoice Feed', FEED_EMPTY_NO_INVOICES],
  ['a filter that matches nothing', LIST_EMPTY_FILTERED],
])('%s empty list', (_page, message) => {
  it('with no bill at all, says No bills yet with one primary button and not its own message', () => {
    const html = render(false, message);
    expect(html).toContain('<h3 class="empty-state__title">No bills yet</h3>');
    expect(html).toContain('Your first bill takes about a minute. Anything you already added, like customers and items, is saved.');
    expect(html.match(/<button/g)).toHaveLength(1);
    expect(html).toContain('button button--primary empty-state__cta');
    expect(html).toContain('>Finish your first bill</button>');
    expect(html).not.toContain(message);
  });

  it('with bills, keeps its own message and shows no button', () => {
    const html = render(true, message);
    expect(html).toContain(message.replace(/'/g, '&#x27;'));
    expect(html).not.toContain('No bills yet');
    expect(html).not.toContain('<button');
  });

  it('while the lookup is loading or failed, keeps its own message', () => {
    const html = render(undefined, message);
    expect(html).toContain(message.replace(/'/g, '&#x27;'));
    expect(html).not.toContain('No bills yet');
  });
});
