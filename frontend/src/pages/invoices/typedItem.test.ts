import { describe, expect, it } from 'vitest';
import { itemNotice, itemProblem, nextUnsavedLineId } from './typedItem';

/* #1297: what a bill line says under its item box. */
describe('itemProblem', () => {
  it('has none once an item is picked', () => {
    expect(itemProblem('7', 'Tata Salt 1kg', { name: 'Tata Salt 1kg', result: 'unsaved' })).toBeNull();
  });

  it('is the empty-box problem when nothing is typed', () => {
    expect(itemProblem('', '', undefined)).toEqual({ kind: 'product' });
    expect(itemProblem('', '   ', undefined)).toEqual({ kind: 'product' });
    expect(itemProblem('', undefined, undefined)).toEqual({ kind: 'product' });
  });

  it('names the typed text once the box was left with it', () => {
    expect(itemProblem('', 'Tata Salt 1kg ', { name: 'Tata Salt 1kg', result: 'unsaved' }))
      .toEqual({ kind: 'item-unsaved', name: 'Tata Salt 1kg' });
    expect(itemProblem('', 'Rice', { name: 'Rice', result: 'several', count: 2 }))
      .toEqual({ kind: 'item-ambiguous', name: 'Rice', count: 2 });
  });

  it('says nothing yet while the name is being typed, changed, or checked with the server', () => {
    expect(itemProblem('', 'Tata Salt', undefined)).toEqual({ kind: 'item-pending' });
    expect(itemProblem('', 'Tata Salt 1kg', { name: 'Tata Salt', result: 'unsaved' })).toEqual({ kind: 'item-pending' });
    expect(itemProblem('', 'Tata Salt 1kg', { name: 'Tata Salt 1kg', result: 'pending' })).toEqual({ kind: 'item-pending' });
  });
});

describe('itemNotice: hint before Create invoice, error after', () => {
  const unsaved = { kind: 'item-unsaved', name: 'Tata Salt 1kg' } as const;
  const several = { kind: 'item-ambiguous', name: 'Rice', count: 2 } as const;

  it('is a grey hint when the box is left with a name that is not saved, before any save', () => {
    expect(itemNotice(unsaved, false)).toEqual({ tone: 'hint', problem: unsaved });
    expect(itemNotice(several, false)).toEqual({ tone: 'hint', problem: several });
  });

  it('turns into the red error, same text, once Create invoice was refused for the line', () => {
    expect(itemNotice(unsaved, true)).toEqual({ tone: 'error', problem: unsaved });
    expect(itemNotice(several, true)).toEqual({ tone: 'error', problem: several });
  });

  it('shows the empty-box message only after a refused save', () => {
    expect(itemNotice({ kind: 'product' }, false)).toBeNull();
    expect(itemNotice({ kind: 'product' }, true)).toEqual({ tone: 'error', problem: { kind: 'product' } });
  });

  it('shows nothing while the name is still being typed or checked', () => {
    expect(itemNotice({ kind: 'item-pending' }, false)).toBeNull();
    expect(itemNotice({ kind: 'item-pending' }, true)).toBeNull();
    expect(itemNotice(null, true)).toBeNull();
  });
});

describe('nextUnsavedLineId', () => {
  const lines = [
    { id: 1, unsaved: false },
    { id: 2, unsaved: true },
    { id: 3, unsaved: true },
    { id: 4, unsaved: false },
    { id: 5, unsaved: true },
  ];

  it('goes to the next line after the saved one that still has an unsaved name', () => {
    expect(nextUnsavedLineId(lines, 2)).toBe(3);
    expect(nextUnsavedLineId(lines, 3)).toBe(5);
    expect(nextUnsavedLineId(lines, 4)).toBe(5);
  });

  it('goes back to an earlier one when none is left after it', () => {
    expect(nextUnsavedLineId(lines, 5)).toBe(2);
  });

  it('never picks the line just saved, and is null when none is left', () => {
    expect(nextUnsavedLineId([{ id: 2, unsaved: true }], 2)).toBeNull();
    expect(nextUnsavedLineId([{ id: 1, unsaved: false }, { id: 2, unsaved: false }], 1)).toBeNull();
  });
});
