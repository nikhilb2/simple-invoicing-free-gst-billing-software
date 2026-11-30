import { expect, test } from 'vitest';
import { SALES_SCAN_HINT, pasteSerialsLabel } from './ScanBar';

test('paste button label uses the singular for one serial', () => {
  expect(pasteSerialsLabel(0)).toBe('Add serials');
  expect(pasteSerialsLabel(1)).toBe('Add 1 serial');
  expect(pasteSerialsLabel(2)).toBe('Add 2 serials');
});

test('the sales hint says Enter adds the code, not that it submits the bill (#1219)', () => {
  expect(SALES_SCAN_HINT).toBe('Scan or type a code and press Enter to add it to the bill. Esc leaves the box.');
  expect(SALES_SCAN_HINT).not.toMatch(/submit/i);
});
