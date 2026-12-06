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
