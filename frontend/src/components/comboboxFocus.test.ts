import { describe, expect, it } from 'vitest';
import { focusLeftCombobox } from './comboboxFocus';

// Tests run in plain Node with no DOM, so the root is a stand-in that knows
// which nodes it holds. The wiring (root onBlur -> this -> setOpen(false)) is
// checked in the browser, see the PR.
const inside = {};
const outside = {};
const root = { contains: (n: unknown) => n === inside };

describe('focusLeftCombobox', () => {
  it('is true when focus lands on an element outside the combobox (Tab or Shift+Tab away)', () => {
    expect(focusLeftCombobox(root, outside)).toBe(true);
  });

  it('is false while focus stays inside (input to list or clear button)', () => {
    expect(focusLeftCombobox(root, inside)).toBe(false);
  });

  it('is false when focus lands nowhere, so a mouse option pick or scrollbar drag keeps the list', () => {
    expect(focusLeftCombobox(root, null)).toBe(false);
  });

  it('is false without a root', () => {
    expect(focusLeftCombobox(null, outside)).toBe(false);
  });
});
