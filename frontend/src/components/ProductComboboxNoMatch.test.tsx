import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import ProductCombobox from './ProductCombobox';

const noop = () => undefined;
const source = readFileSync(fileURLToPath(new URL('./ProductCombobox.tsx', import.meta.url)), 'utf8');
const styles = readFileSync(fileURLToPath(new URL('../styles.css', import.meta.url)), 'utf8');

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

  it('closes after an outside press ends, not on mousedown', () => {
    // The block is in the flow, so closing on mousedown would move the control
    // under the pointer up mid-press and lose the click. The page gate holds
    // the close until the click is done (#1404, as the #1376 hint does); a
    // gate of the effect's own would be disposed (dropping the queued close)
    // when value, products or picked changes mid-press.
    expect(source).toContain('runAfterPress(`combobox-outside-${id}`, () => {');
    expect(source).not.toContain('createPressGate(document)');
    expect(source).not.toContain("gate.run('close'");
    expect(source).not.toContain('gate.dispose()');
  });

  it('the blur close also waits for the press', () => {
    // A press on a button or another input moves focus, so the box's onBlur
    // fires at mousedown, mid-press: closing the block then moves the control
    // under the pointer and its click never fires. Held until the click is
    // done, under its own key so it cannot replace the outside close. Tab has
    // no mousedown, so it still closes at once.
    const onBlur = source.slice(source.indexOf('onBlur={(e) => {'), source.indexOf('onBlur={(e) => {') + 1600);
    expect(onBlur).toContain('runAfterPress(`combobox-blur-${id}`, () => {');
    expect(onBlur).toContain('focusLeftCombobox');
  });

  it('aligns the row to the item input only while the block is shown, in the container block', () => {
    // The alignment rules belong to the desktop grid, so they live in the
    // @container composer-lines (min-width: 760px) block - not the phone's
    // @media (max-width: 767px), where they never fire on a laptop. They apply
    // only while the no-match block is shown (:has(.combobox__no-match)), so a
    // normal line's cells fill the row as before, and the row's number stays at
    // the top with the rest.
    const container = styles.slice(styles.indexOf('@container composer-lines (min-width: 760px)'));
    expect(container).toContain('.composer-line:has(.combobox__no-match) > .composer-line__number');
    expect(container).toContain('.composer-line:has(.combobox__no-match) > .composer-line__qty');
    expect(container).toContain('.composer-line:has(.combobox__no-match) .line-item__amount');
    expect(container).toContain('.composer-line:has(.combobox__no-match) .line-item__footer > .button--icon');
    const media = styles.slice(styles.indexOf('@media (max-width: 767px)'), styles.indexOf('@container composer-lines (min-width: 760px)'));
    expect(media).not.toContain('combobox__no-match');
  });

  it('renders a closed box quietly', () => {
    const html = renderToString(<ProductCombobox id="p" products={[]} value="" onChange={noop} onCreateNew={noop} noun="item" />);
    expect(html).not.toContain('No items matching');
    expect(html).not.toContain('role="listbox"');
  });
});
