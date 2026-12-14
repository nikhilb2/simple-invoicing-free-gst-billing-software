import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom/server';
import { describe, expect, it } from 'vitest';
import CataloguePage from './CataloguePage';

function renderCatalogue(initialEntry = '/catalogue') {
  return renderToStaticMarkup(
    <StaticRouter location={initialEntry}>
      <CataloguePage />
    </StaticRouter>,
  );
}

describe('CataloguePage tabs and tabpanel (issue 1516)', () => {
  it.each([
    { entry: '/catalogue', view: 'all', label: 'All items' },
    { entry: '/catalogue?view=low', view: 'low', label: 'Low stock' },
    { entry: '/catalogue?view=inactive', view: 'inactive', label: 'Not stocked' },
  ])('connects the selected $label tab to a matching tabpanel', ({ entry, view, label }) => {
    const html = renderCatalogue(entry);

    // Selected tab has matching id and aria-controls
    const selectedTab = html.match(/<button[^>]*role="tab"[^>]*aria-selected="true"[^>]*>[^<]*<\/button>/);
    expect(selectedTab).not.toBeNull();
    expect(selectedTab![0]).toContain(`id="tab-${view}"`);
    expect(selectedTab![0]).toContain(`aria-controls="tabpanel-${view}"`);
    expect(selectedTab![0]).toContain(`>${label}</button>`);

    // Exactly one tabpanel exists, matching the selected tab and preserving stack spacing
    const panels = html.match(/role="tabpanel"/g) ?? [];
    expect(panels).toHaveLength(1);
    expect(html).toContain(
      `<div class="tab-panel stack" role="tabpanel" id="tabpanel-${view}" aria-labelledby="tab-${view}" tabindex="0">`,
    );

    // The catalogue toolbar sits inside the tabpanel
    const panelStart = html.indexOf(`id="tabpanel-${view}"`);
    const toolbarStart = html.indexOf('class="catalogue-toolbar"');
    expect(panelStart).toBeGreaterThan(-1);
    expect(toolbarStart).toBeGreaterThan(panelStart);
  });
});

describe('CataloguePage delete refusals (issue 1650)', () => {
  const source = readFileSync(new URL('./CataloguePage.tsx', import.meta.url), 'utf8');
  const feed = readFileSync(new URL('./InvoicesAdvancedView.tsx', import.meta.url), 'utf8');

  it('keeps its error toast on screen until it is closed', () => {
    expect(source).toContain('errorDurationMs={null}');
  });

  it('offers See the bills only for the product_on_bills refusal, and goes to the filtered feed', () => {
    expect(source).toContain("getApiErrorCode(err) === 'product_on_bills'");
    expect(source).toContain("label: 'See the bills'");
    expect(source).toContain('`/invoices-view?product_id=${productId}`');
  });

  it('opens the feed with cancelled bills shown when it arrives with a product_id', () => {
    const effect = feed.slice(feed.indexOf("searchParams.get('product_id')"));
    expect(effect.slice(0, effect.indexOf('}, []);'))).toContain('setShowCancelled(true)');
  });
});

describe('CataloguePage when the list does not load (issue 1760)', () => {
  const source = readFileSync(new URL('./CataloguePage.tsx', import.meta.url), 'utf8');
  const failedLoad = source.slice(source.indexOf('setLoadFailed(true)') - 200, source.indexOf('setLoadFailed(true)') + 200);

  it('speaks once, in the panel, with no toast behind it', () => {
    expect(failedLoad).toContain('setLoadFailed(true)');
    expect(failedLoad).not.toContain('setError(');
  });

  it('says it could not load and what to do, with Try again', () => {
    expect(source).toContain('message="The catalogue could not be loaded. Check your internet and try again."');
    expect(source).toContain("label: 'Try again', onClick: () => void loadData()");
  });
});
