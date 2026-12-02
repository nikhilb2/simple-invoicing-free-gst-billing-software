import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/* The composer is not rendered in tests (no DOM), so the wiring of #1277 is
   checked in its source, as ComposerDisclosures.test.tsx does for the toggles. */
const source = readFileSync(new URL('./InvoicesPageView.tsx', import.meta.url), 'utf8');

describe('the flat line discount in the composer (#1277)', () => {
  it('works the line amount before GST out without the discount, as the server does', () => {
    expect(source).toContain('function lineAmountBeforeGst(');
    expect(source).toMatch(/discountProblem\(item\.discount_value, item\.discount_type, lineAmountBeforeGst\(item\)\)/);
  });

  it('leaves a discount that cannot be saved out of the line amount and the bill totals', () => {
    const left = source.match(/discountValue: lineFieldProblem\(item, 'discount'\) \? undefined : Number\(item\.discount_value\)/g) ?? [];
    expect(left).toHaveLength(2);
    expect(source).not.toMatch(/discountValue: Number\(item\.discount_value\),/);
  });

  it('blocks the save through custom validity on the discount field, like the price field', () => {
    expect(source).toMatch(/id=\{`item-disc-value-\$\{item\.id\}`\}[\s\S]*?setCustomValidity\(lineFieldProblem\(item, 'discount'\) === 'discount-line'/);
  });

  it('shows the message under the discount field with the line amount', () => {
    expect(source).toContain("lineError('discount')");
    expect(source).toMatch(/fieldProblemMessage\(kind, '', whole, kind === 'discount-line' \? lineAmountText\(item\) : ''\)/);
  });
});
