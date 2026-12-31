import { createRef } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';
import { ImportSummary } from './ImportModal';

function render(result: { created: number; updated: number; errors: Array<{ row: number; message: string; code?: string }> }) {
  return renderToStaticMarkup(<ImportSummary result={result} resultRef={createRef<HTMLDivElement>()} />);
}

describe('ImportSummary', () => {
  test('a refused file shows its message without "Row 0" or "Fix the rows below"', () => {
    const html = render({
      created: 0,
      updated: 0,
      errors: [{ row: 0, message: 'This is an Excel file, not a CSV.' }],
    });
    expect(html).toContain('File not imported');
    expect(html).toContain('This is an Excel file, not a CSV.');
    expect(html).not.toContain('Row 0');
    expect(html).not.toContain('Fix the rows below');
  });

  test('row errors still list each row', () => {
    const html = render({
      created: 0,
      updated: 0,
      errors: [{ row: 3, message: 'Missing Item Code / SKU' }],
    });
    expect(html).toContain('Row 3');
    expect(html).toContain('Fix the rows below');
  });

  const repeated = (row: number, name: string, code = 'PLB') => ({
    row,
    message: `${name}: Item Code ${code} is already used on row 2.`,
    code: 'repeated_item_code',
  });

  test('repeated Item Code rows get one paragraph as in the mockup: bold line, explanation, rows imported', () => {
    const html = render({
      created: 1,
      updated: 0,
      errors: [repeated(3, 'A'), repeated(4, 'B'), repeated(5, 'C'), repeated(6, 'D'), repeated(7, 'E')],
    });
    expect(html).toContain('<strong>5 rows use an Item Code that is already used higher up in this file.</strong>');
    expect(html).toContain(
      'Each item needs its own Item Code, for example PLB-001, PLB-002, so these rows were skipped. Give them their own codes and import the file again.',
    );
    expect(html).toContain('import the file again. The 1 valid row was imported.</p>');
    expect(html).not.toContain('row were imported');
    expect(html).not.toContain('only the rows below were skipped');
    expect(html).toContain('A: Item Code PLB is already used on row 2.');
  });

  test('a single repeated Item Code row reads in the singular', () => {
    const html = render({ created: 2, updated: 0, errors: [repeated(4, 'B', 'N-3')] });
    expect(html).toContain('<strong>1 row uses an Item Code that is already used higher up in this file.</strong>');
    expect(html).toContain('for example N-3-001, N-3-002, so this row was skipped. Give it its own code and import');
    expect(html).toContain('The 2 valid rows were imported');
  });

  test('the bold line uses the first repeated code', () => {
    const html = render({ created: 0, updated: 2, errors: [repeated(4, 'B', 'ZED'), repeated(5, 'C', 'PLB')] });
    expect(html).toContain('for example ZED-001, ZED-002');
  });

  test('other row errors alone do not show the bold line', () => {
    const html = render({ created: 1, updated: 0, errors: [{ row: 3, message: 'Invalid Selling Price for X' }] });
    expect(html).not.toContain('<strong>');
    expect(html).not.toContain('higher up in this file');
  });

  test('repeated rows with nothing imported say so in the same paragraph', () => {
    const html = render({ created: 0, updated: 0, errors: [repeated(3, 'A')] });
    expect(html).toContain('import the file again. No rows were imported.</p>');
  });

  test('other row errors keep the usual hint with the plural fixed', () => {
    const html = render({ created: 1, updated: 0, errors: [{ row: 3, message: 'Invalid Selling Price for X' }] });
    expect(html).toContain('The 1 valid row was imported — only the rows below were skipped.');
  });

  test('a repeated-code message without the code field is not treated as one', () => {
    const html = render({ created: 1, updated: 0, errors: [{ row: 3, message: 'A: Item Code PLB is already used on row 2.' }] });
    expect(html).not.toContain('<strong>');
  });
});
