import { describe, expect, it } from 'vitest';
import { PAPER_LABELS, initialPaper, printHint } from './paper';

describe('initialPaper', () => {
  it('uses the company default for a transaction', () => {
    expect(initialPaper('thermal80')).toBe('thermal80');
    expect(initialPaper('a5', true)).toBe('a5');
  });

  it('falls back to A4 for a report on thermal, or with no default', () => {
    expect(initialPaper('thermal58', true)).toBe('a4');
    expect(initialPaper(undefined)).toBe('a4');
  });
});

describe('paper labels and print hints', () => {
  it('names the papers the way owners say them', () => {
    expect(PAPER_LABELS).toEqual({ a4: 'A4', a5: 'A5', thermal80: '80 mm roll', thermal58: '58 mm roll' });
  });

  it('shows no hint for A4', () => {
    expect(printHint('a4')).toBeNull();
    expect(printHint('a4', true)).toBeNull();
  });

  it('names the roll printer and the size for rolls', () => {
    expect(printHint('thermal80')).toBe('In the print window, pick your roll printer, set Paper size to 80 mm and Margins to None.');
    expect(printHint('thermal58')).toBe('In the print window, pick your roll printer, set Paper size to 58 mm and Margins to None.');
  });

  it('leaves out the roll printer for A5', () => {
    expect(printHint('a5')).toBe('In the print window, set Paper size to A5 and Margins to None.');
  });

  it('has a short phone form for every paper that has a hint', () => {
    expect(printHint('thermal80', true)).toBe('In print window: roll printer, 80 mm, Margins None.');
    expect(printHint('thermal58', true)).toBe('In print window: roll printer, 58 mm, Margins None.');
    expect(printHint('a5', true)).toBe('In print window: Paper size A5, Margins None.');
  });
});
