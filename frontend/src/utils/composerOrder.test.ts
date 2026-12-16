import { describe, expect, it } from 'vitest';
import { nextComposerOrder } from './composerOrder';

const plain = { plain: true, touched: false };

describe('nextComposerOrder', () => {
  it('takes the first-bill order for a plain new bill in a company with no bill', () => {
    expect(nextComposerOrder('today', { ...plain, hasInvoice: false })).toBe('first-bill');
  });

  it('never takes it while the lookup is loading or has failed (AC 8)', () => {
    expect(nextComposerOrder('today', { ...plain, hasInvoice: undefined })).toBe('today');
    expect(nextComposerOrder('today', { ...plain, hasInvoice: null })).toBe('today');
  });

  it('never takes it for a company that has a bill', () => {
    expect(nextComposerOrder('today', { ...plain, hasInvoice: true })).toBe('today');
  });

  it('keeps today\'s order when the answer comes after a tap or a key', () => {
    expect(nextComposerOrder('today', { plain: true, touched: true, hasInvoice: false })).toBe('today');
  });

  it('does not move the form under a finger once the first-bill order is showing', () => {
    expect(nextComposerOrder('first-bill', { plain: true, touched: true, hasInvoice: false })).toBe('first-bill');
    // a refetch that has not answered yet does not drop it either
    expect(nextComposerOrder('first-bill', { plain: true, touched: true, hasInvoice: undefined })).toBe('first-bill');
  });

  it('goes back to today\'s order when the first bill is saved', () => {
    expect(nextComposerOrder('first-bill', { plain: true, touched: true, hasInvoice: true })).toBe('today');
  });

  it('is today\'s order for editing, duplicating, repeating, conversions and quotations opened from a link', () => {
    expect(nextComposerOrder('today', { plain: false, touched: false, hasInvoice: false })).toBe('today');
    expect(nextComposerOrder('first-bill', { plain: false, touched: false, hasInvoice: false })).toBe('today');
  });

  it('stays today\'s order once saved, even for a form nobody touched', () => {
    expect(nextComposerOrder('today', { ...plain, hasInvoice: true })).toBe('today');
  });
});
