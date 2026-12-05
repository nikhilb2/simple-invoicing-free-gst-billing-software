import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import ProductCombobox from './ProductCombobox';

const noop = () => undefined;
const source = readFileSync(fileURLToPath(new URL('./ProductCombobox.tsx', import.meta.url)), 'utf8');

describe('the no-match block (issue 1404)', () => {
  it('is a normal block in the flow, not a floating one', () => {
    // It pushes the next controls down instead of covering them: no
    // position: absolute, no z-index, no drop shadow - but the same border,
    // radius and background as before.
    const block = source.slice(source.indexOf('suggestions.length === 0 && (create || noMatchLine)'));
    expect(block).toContain("position: 'static'");
    expect(block).toContain("marginTop: '4px'");
    expect(block).not.toContain('position: ' + "'absolute'");
    expect(block.slice(0, block.indexOf(')) && (') + 800)).not.toContain('zIndex');
    expect(block).not.toContain('boxShadow');
  });

  it('keeps its matches list floating as before', () => {
    const matches = source.slice(source.indexOf('suggestions.length > 0'), source.indexOf('suggestions.length === 0'));
    expect(matches).toContain("position: 'absolute'");
  });

  it('does not give up the focus to a press on the dead line', () => {
    // The preventDefault sits on the div's opening tag, just before the text.
    const at = source.indexOf('No {noun}s matching');
    expect(source.slice(at - 260, at)).toContain('onMouseDown={(e) => e.preventDefault()}');
  });

  it('closes after the press ends, not on mousedown', () => {
    // The block is in the flow, so closing on mousedown would move the control
    // under the pointer up mid-press and lose the click; the press gate holds
    // the close until the click is done (#1404, as the #1376 hint does).
    expect(source).toContain('createPressGate(document)');
    expect(source).toMatch(/gate\.run\('close', \(\) => \{/);
    expect(source).toContain('gate.dispose()');
  });

  it('renders a closed box quietly', () => {
    const html = renderToString(<ProductCombobox id="p" products={[]} value="" onChange={noop} onCreateNew={noop} noun="item" />);
    expect(html).not.toContain('No items matching');
    expect(html).not.toContain('role="listbox"');
  });
});
