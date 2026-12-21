import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const viewPath = path.resolve(__dirname, 'InvoicesPageView.tsx');
const stylesPath = path.resolve(__dirname, '../../styles.css');

describe('stock shortage mobile scroll, focus, and copy (#1696)', () => {
  const viewSource = fs.readFileSync(viewPath, 'utf8');
  const stylesSource = fs.readFileSync(stylesPath, 'utf8');

  it('scrolls the stock-shortage panel into view and focuses the Add stock button', () => {
    expect(viewSource).toContain('stockShortageRef');
    expect(viewSource).toContain('stockShortageButtonRef');
    expect(viewSource).toContain('scrollIntoView');
    expect(viewSource).toContain('prefersReducedMotion()');
    expect(viewSource).toContain('preventScroll: true');
    expect(viewSource).toContain('focusVisible: true');
  });

  it('uses the short toast message for insufficient_stock', () => {
    expect(viewSource).toContain('Not enough stock for ${shortage.productName}. Add stock below and your bill stays as it is.');
  });

  it('renders the exact panel copy, edit-mode wording, and 44px button height', () => {
    expect(viewSource).toContain('Only {stockShortage.available} {stockShortage.productName} in stock. This bill needs {stockShortage.required}.');
    expect(viewSource).toContain('Only {stockShortage.available} {stockShortage.productName} in stock. This change needs {stockShortage.required} more.');
    expect(viewSource).toContain("editingInvoiceId ? 'Update invoice' : 'Create invoice'");
    expect(viewSource).toContain("minHeight: '44px'");
    expect(viewSource).toContain('Maintain inventory');
    expect(viewSource).toContain('data-tour="add-stock"');
  });

  it('defines scroll-margin-block on .stock-shortage for mobile sticky bar clearance', () => {
    expect(stylesSource).toContain('.invoice-composer-page .stock-shortage');
    expect(stylesSource).toContain('scroll-margin-block:');
  });
});
