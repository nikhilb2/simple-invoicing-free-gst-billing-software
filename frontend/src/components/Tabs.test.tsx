import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import Tabs, { TabPanel } from './Tabs';

describe('Tabs and TabPanel', () => {
  it('links each tab to its panel id and applies optional TabPanel className', () => {
    const html = renderToStaticMarkup(
      <div>
        <Tabs
          tabs={[
            { id: 'one', label: 'One' },
            { id: 'two', label: 'Two' },
          ]}
          value="one"
          onChange={() => {}}
          label="Example tabs"
        />
        <TabPanel id="one" className="stack">
          <p>First panel</p>
        </TabPanel>
      </div>,
    );

    expect(html).toContain('id="tab-one"');
    expect(html).toContain('aria-controls="tabpanel-one"');
    expect(html).toContain(
      '<div class="tab-panel stack" role="tabpanel" id="tabpanel-one" aria-labelledby="tab-one" tabindex="0">',
    );
  });

  it('omits extra spacing in class attribute when className is not provided', () => {
    const html = renderToStaticMarkup(
      <TabPanel id="plain">
        <p>Plain panel</p>
      </TabPanel>,
    );

    expect(html).toContain(
      '<div class="tab-panel" role="tabpanel" id="tabpanel-plain" aria-labelledby="tab-plain" tabindex="0">',
    );
  });
});
