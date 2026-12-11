import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { renderToString } from 'react-dom/server';
import ConfirmDialog from '../../components/ConfirmDialog';
import {
  asksForPick,
  canSaveKeep,
  confirmButton,
  confirmCodes,
  confirmOutro,
  confirmTitle,
  counterState,
  dropStaleTicks,
  filterSerials,
  keepHint,
  keepIntro,
  keepIntroText,
  keepSuccessToast,
  keepTitle,
  needsKeepPicker,
  noMatchText,
  parseOwedCount,
  scannerPick,
  showSearch,
  showingText,
  tickAllLabel,
  toggleShown,
  unticked,
  writeOffLine,
} from './keepPicker';

const codes = ['358801234567000', '358801234567037', '358801234567074', '358801234567111', '358801234567148'];

describe('keep picker rules (issue 972)', () => {
  it('shows only when serials outnumber the shelf', () => {
    expect(needsKeepPicker(3, 5)).toBe(true);
    expect(needsKeepPicker(3, 3)).toBe(false);
    expect(needsKeepPicker(5, 2)).toBe(false);
    expect(needsKeepPicker(3, 0)).toBe(false);
  });

  it('words the title and intro with singular and plural', () => {
    expect(keepTitle(3)).toBe('Which 3 are still in your shop?');
    expect(keepIntroText('Redmi 13C', 3, 5)).toBe(
      'Redmi 13C has 3 units on the shelf, but we have 5 serial numbers in stock. Some units were sold while tracking was off. Tick the 3 you still have. The other 2 will be written off.',
    );
    expect(keepIntro('Phone', 1, 2).units).toBe('1 unit');
    expect(keepIntro('Phone', 1, 2).writeOff).toBe(1);
    expect(keepIntroText('Phone', 1, 2)).toContain('The other 1 will be written off.');
  });

  it('gives the counter a state and the right hint', () => {
    expect(counterState(0, 3)).toBe('short');
    expect(counterState(3, 3)).toBe('complete');
    expect(counterState(4, 3)).toBe('over');
    expect(keepHint(0, 3)).toEqual({ text: 'Tick the 3 you still have.', alert: false });
    expect(keepHint(2, 3)).toEqual({ text: 'Tick 1 more.', alert: false });
    expect(keepHint(3, 3)).toBeNull();
    expect(keepHint(4, 3)).toEqual({ text: '1 too many. Untick 1.', alert: true });
    expect(keepHint(7, 3)?.text).toBe('4 too many. Untick 4.');
  });

  it('enables Save only on an exact pick and when idle', () => {
    expect(canSaveKeep(3, 3, { loading: false, saving: false })).toBe(true);
    expect(canSaveKeep(2, 3, { loading: false, saving: false })).toBe(false);
    expect(canSaveKeep(4, 3, { loading: false, saving: false })).toBe(false);
    expect(canSaveKeep(3, 3, { loading: true, saving: false })).toBe(false);
    expect(canSaveKeep(3, 3, { loading: false, saving: true })).toBe(false);
  });

  it('shows the write-off line only when the pick is exact', () => {
    expect(writeOffLine(3, 3, 5)).toBe('2 serials will be written off.');
    expect(writeOffLine(3, 3, 4)).toBe('1 serial will be written off.');
    expect(writeOffLine(2, 3, 5)).toBeNull();
    expect(writeOffLine(4, 3, 5)).toBeNull();
  });

  it('shows search and Tick all only above 8 serials', () => {
    expect(showSearch(8)).toBe(false);
    expect(showSearch(9)).toBe(true);
    expect(showSearch(40)).toBe(true);
  });

  it('filters by what was typed and keeps the full list for an empty box', () => {
    expect(filterSerials(codes, '')).toBe(codes);
    expect(filterSerials(codes, '  ')).toBe(codes);
    expect(filterSerials(codes, '111')).toEqual(['358801234567111']);
    expect(filterSerials(codes, '0')).toHaveLength(codes.filter((c) => c.includes('0')).length);
    expect(filterSerials(codes, 'zzz')).toEqual([]);
    expect(showingText(1, 40)).toBe('Showing 1 of 40');
    expect(noMatchText('959')).toBe('No serial number has "959". Ticked ones stay ticked.');
  });

  it('ticks on Enter only when exactly one serial matches (scanner)', () => {
    expect(scannerPick(codes, '148')).toBe('358801234567148');
    expect(scannerPick(codes, '3588')).toBeNull();
    expect(scannerPick(codes, 'nope')).toBeNull();
    expect(scannerPick(codes, '')).toBeNull();
    expect(scannerPick(codes, '358801234567074')).toBe('358801234567074');
  });

  it('lists the unticked codes and drops ticks that vanished after a reload', () => {
    const ticked = new Set(['358801234567037', '358801234567074', '358801234567148']);
    expect(unticked(codes, ticked)).toEqual(['358801234567000', '358801234567111']);
    const live = codes.filter((c) => c !== '358801234567074');
    expect([...dropStaleTicks(ticked, live)]).toEqual(['358801234567037', '358801234567148']);
  });

  it('words the confirm: first 4 codes, then "and k more"', () => {
    expect(confirmTitle(2)).toBe('Write off 2 serials?');
    expect(confirmTitle(1)).toBe('Write off 1 serial?');
    expect(confirmButton(15)).toBe('Write off 15 and turn on tracking');
    expect(confirmOutro(3)).toBe("Your stock stays at 3. You can't undo this from the app.");
    expect(confirmCodes(codes.slice(0, 2))).toEqual({ shown: codes.slice(0, 2), more: null });
    expect(confirmCodes(codes.slice(0, 4)).more).toBeNull();
    expect(confirmCodes(codes)).toEqual({ shown: codes.slice(0, 4), more: 'and 1 more' });
    const many = Array.from({ length: 15 }, (_, i) => `S${i}`);
    expect(confirmCodes(many).more).toBe('and 11 more');
  });

  it('words the success toast', () => {
    expect(keepSuccessToast(3, 2)).toBe('Serial tracking is on. 3 kept, 2 written off.');
  });

  it('renders a confirm dialog with rich message content', () => {
    const html = renderToString(
      <ConfirmDialog
        danger
        title={confirmTitle(2)}
        message={<span>first <b>code</b></span>}
        confirmText={confirmButton(2)}
        cancelText="Go back"
        onConfirm={() => {}}
        onCancel={() => {}}
      />,
    );
    expect(html).toContain('Write off 2 serials?');
    expect(html).toContain('<b>code</b>');
    expect(html).toContain('button--danger');
    expect(html).toContain('Go back');
  });
});

describe('retarget from the server text', () => {
  it('reads the count from both wordings the server uses, in any case', () => {
    expect(parseOwedCount('Redmi has 3 units in stock — provide 2 serial numbers to enable serial tracking')).toBe(2);
    expect(parseOwedCount('X has 3 units in stock — provide 1 serial number to enable serial tracking')).toBe(1);
    expect(parseOwedCount(
      'X has 5 serial numbers in stock but only 3 units on the shelf. Provide the 3 serial numbers of the units still on the shelf to keep them and write off the rest.',
    )).toBe(3);
    expect(parseOwedCount('PROVIDE 4 SERIAL NUMBERS')).toBe(4);
    expect(parseOwedCount('Serial X is not an in-stock unit of Y')).toBeNull();
  });

  it('knows when the server is asking for the pick', () => {
    expect(asksForPick('Provide the 3 serial numbers of the units still on the shelf to keep them and write off the rest.')).toBe(true);
    expect(asksForPick('provide 2 serial numbers to enable serial tracking')).toBe(false);
  });
});

describe('search, Tick these N and scroll reset (PR 1721 review)', () => {
  const forty = Array.from({ length: 40 }, (_, i) => `9591${String(i).padStart(4, '0')}`);

  it('labels the link for the rows shown', () => {
    const none = new Set<string>();
    expect(tickAllLabel(forty, none, '')).toBe('Tick all');
    expect(tickAllLabel(forty, new Set(forty), '  ')).toBe('Untick all');
    const shown = filterSerials(forty, '95910003');
    expect(tickAllLabel(forty.slice(0, 10), none, '9591000')).toBe('Tick these 10');
    expect(tickAllLabel(forty.slice(0, 10), new Set(forty.slice(0, 10)), '9591000')).toBe('Untick these 10');
    expect(tickAllLabel(shown, none, '95910003')).toBe('Tick these 1');
  });

  it('ticks and unticks only the rows shown and leaves the hidden ticks alone', () => {
    const shown = forty.slice(0, 10);
    const hiddenTick = forty[30];
    const ticked = toggleShown(new Set([hiddenTick, forty[2]]), shown);
    expect([...ticked].sort()).toEqual([hiddenTick, ...shown].sort());
    expect(ticked.size).toBe(11);
    const after = toggleShown(ticked, shown);
    expect([...after]).toEqual([hiddenTick]);
  });

  it('does nothing with no rows shown', () => {
    const ticked = new Set([forty[1]]);
    expect([...toggleShown(ticked, [])]).toEqual([forty[1]]);
  });

  it('with no search it covers the whole list', () => {
    expect(toggleShown(new Set(), forty).size).toBe(40);
    expect(toggleShown(new Set(forty), forty).size).toBe(0);
  });

  const modal = readFileSync(fileURLToPath(new URL('../../components/SerialBackfillModal.tsx', import.meta.url)), 'utf8');

  it('resets the list scroll on every change of the search text, Enter and clear included', () => {
    expect(modal).toContain('ref={listRef}');
    expect(modal).toMatch(/function changeQuery\(next: string\) \{\s*setQuery\(next\);\s*if \(listRef\.current\) listRef\.current\.scrollTop = 0;/);
    expect(modal).toContain('onChange={(event) => changeQuery(event.target.value)}');
    expect(modal).toMatch(/if \(code\) \{[^}]*changeQuery\(''\)/);
    expect(modal.match(/setQuery\(/g)).toHaveLength(1);
  });

  it('uses a plain text search box with the numeric keypad, so no browser clear x', () => {
    const input = modal.slice(modal.indexOf('id="serial-keep-search"'), modal.indexOf('onKeyDown={onSearchKey}'));
    expect(input).toContain('type="text"');
    expect(input).not.toContain('type="search"');
    expect(input).toContain('inputMode="numeric"');
    expect(input).toContain('placeholder="Type or scan the last digits"');
  });

  it('hides the link when no row is shown', () => {
    expect(modal).toContain('searchOn && visible.length > 0 ?');
  });
});
