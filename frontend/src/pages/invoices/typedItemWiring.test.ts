import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { useInvoiceComposerStore } from '../../store/useInvoiceComposerStore';

/* #1297. The tests run without a DOM, so the wiring between the item box, the
   page and the add-item sheet is read from the source. */
const source = (file: string) => readFileSync(fileURLToPath(new URL(file, import.meta.url)), 'utf8');
const page = source('./InvoicesPageView.tsx');
const box = source('../../components/ProductCombobox.tsx');

describe('the bill line keeps what was typed in its item box', () => {
  it('hands the typed text to the page and says when the box is left with it', () => {
    expect(page).toContain('onQueryChange={(text) => setTypedName(item.id, text)}');
    expect(page).toContain('onLeaveUnpicked={(text) => void checkTypedName(item.id, text)}');
    expect(box).toMatch(/if \(match\.kind === 'exact'\) handleSelect\(match\.product, 'typed'\);\s*else onLeaveUnpicked\?\.\(query\);/);
  });

  it('opens the list on the matches when a box holding typed text is focused', () => {
    expect(box).toContain('onFocus={handleFocus}');
    expect(box).toMatch(/const filter = filtersOnFocus\(query,/);
    expect(box).toContain('setSearching(filter);');
  });

  it('picks exact matches on Create invoice before the fields are checked', () => {
    const submit = page.slice(page.indexOf('async function handleSubmitInvoice'));
    const pick = submit.indexOf('matchTypedItem(item.typedName');
    const check = submit.indexOf('checkValidity()');
    expect(pick).toBeGreaterThan(0);
    expect(pick).toBeLessThan(check);
  });
});

/* Follow-up to #1298: the page must say "picked by the page" at every place it
   auto-picks, or a typed price is overwritten. Each call site is checked on its own. */
describe('auto-picks keep a typed price', () => {
  it('passes byPage when the box is left with an exact name', () => {
    expect(page).toContain('pickLineProduct(itemId, match.product, true);');
  });

  it('passes byPage when Create invoice picks exact names', () => {
    expect(page).toContain("if (match.kind === 'exact') pickLineProduct(item.id, match.product, true);");
  });

  it('passes byPage when the box picked the item by its typed text, not from the list', () => {
    expect(page).toContain("onChange={(_productId, newProduct, how) => pickLineProduct(item.id, newProduct, how === 'typed')}");
  });

  it('applies byPage through linePickedWith', () => {
    expect(page).toContain('? linePickedWith(item, product, byPage)');
  });

  it('keeps the typed cost on a purchase after Add', () => {
    expect(page).toContain('unit_price: priceAfterAdd(item.unit_price, product.price, isSaleLike, Boolean(item.productId))');
  });
});

describe('"Add … as a new item"', () => {
  it('opens the sheet with the line\'s name and price, marked as the line\'s button', () => {
    expect(page).toContain("onAdd={() => openProductCreateFromLine(item.typedName?.trim() ?? '', item.id, sheetPriceFromLine(item, isSaleLike), true)}");
    useInvoiceComposerStore.getState().openProductCreateFromLine('Tata Salt 1kg', 2, ' 28 ', true);
    const state = useInvoiceComposerStore.getState();
    expect([state.productCreateName, state.productCreatePrice, state.productCreateLineId, state.productCreateFromFix])
      .toEqual(['Tata Salt 1kg', '28', 2, true]);
    useInvoiceComposerStore.getState().openProductCreateModal();
    expect(useInvoiceComposerStore.getState().productCreatePrice).toBe('');
    expect(useInvoiceComposerStore.getState().productCreateFromFix).toBe(false);
    useInvoiceComposerStore.getState().closeProductCreateModal();
  });

  it('moves on to the next unsaved line after Save, only when opened from the button', () => {
    expect(page).toContain('if (productCreateFromFix) focusNextUnsavedLine(itemId, rechecked.lines, rechecked.checks);');
    expect(page).toContain("document.getElementById(`invoice-product-${nextId}-fix`)");
    expect(page).toContain("scrollIntoView({ block: 'center'");
  });
});

/* #1350 should-fix 2 and 3: the Customer box text and the composer load. */
describe('customer typed text and the composer load', () => {
  it('clears the typed text and its ref when the picked customer changes from outside', () => {
    expect(page).toMatch(/useEffect\(\(\) => \{\s*customerTextRef\.current = '';\s*setCustomerText\(''\);\s*\}, \[selectedLedgerId\]\);/);
  });

  it('keeps the picked ledger when the composer load replaces the list', () => {
    expect(page).toContain('keepPickedLedger(loadedLedgers, current, useInvoiceComposerStore.getState().selectedLedgerId)');
    expect(page).not.toContain('setLedgers(composerQuery.data.ledgers)');
  });

  it('asks the server whenever the list is partial and the page has no exact match', () => {
    expect(page).toContain('needsServerLookup(match, ledgersPartial)');
  });
});

/* #1350 must fix (#1252): a press on a save button runs before the Customer box's blur, which puts the
   picked name back and clears the page's text. The page notes the text at the press and refuses on it. */
describe('Create invoice with text typed over a picked customer', () => {
  const submit = page.slice(page.indexOf('async function handleSubmitInvoice'));

  it('notes the Customer box text when the pointer goes down on every save button', () => {
    expect(page.match(/onPointerDown=\{noteCustomerTextAtPress\} onMouseDown=\{noteCustomerTextAtPress\}/g)).toHaveLength(4);
    expect(page).toContain('customerTextAtPressRef.current = customerTextRef.current;');
  });

  it('reads the note, clears it, and refuses or picks before the fields are checked', () => {
    const read = submit.indexOf('typedOverPicked(selectedLedgerId, customerText, customerTextAtPressRef.current)');
    const clear = submit.indexOf("customerTextAtPressRef.current = '';");
    const refuse = submit.indexOf('setCustomerFocus(');
    const check = submit.indexOf('checkValidity()');
    expect(read).toBeGreaterThan(0);
    expect(clear).toBeGreaterThan(read);
    expect(refuse).toBeGreaterThan(clear);
    expect(refuse).toBeLessThan(check);
  });

  it('asks the server when the page may be partial, as the unpicked path does', () => {
    const branch = submit.slice(0, submit.indexOf('checkValidity()'));
    expect(branch).toContain('needsServerLookup(customerMatch, ledgersPartial)');
    expect(branch).toContain('lookUpLedgerName(typedOver)');
  });

  it('drops a stale note when the press is released elsewhere, cancelled, or the keyboard is used', () => {
    for (const event of ["'pointerdown'", "'pointerup'", "'pointercancel'", "'keydown'"]) {
      expect(page).toContain(`document.addEventListener(${event},`);
    }
  });
});
