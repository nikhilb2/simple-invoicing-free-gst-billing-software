import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('money page dialogs keep keyboard focus inside (issue 1198)', () => {
  const dialogs = [
    ['../components/LedgerDeleteDialog.tsx', 'useDialogFocus(panelRef, { initialFocus: keepRef })'],
    ['../components/ExportBillsDialog.tsx', 'useDialogFocus(panelRef)'],
    ['../components/PublicLinksDialog.tsx', 'useDialogFocus(panelRef)'],
    ['../pages/QuotationsPage.tsx', 'useDialogFocus(statusPanelRef, { active: statusAction !== null })'],
    ['../pages/CashBankPage.tsx', 'useDialogFocus(entryPanelRef, { active: showEntryModal })'],
    ['../pages/LedgerViewPage.tsx', 'useDialogFocus(paymentPanelRef, { active: showPaymentForm })'],
    ['../pages/LedgerViewPage.tsx', 'useDialogFocus(editPaymentPanelRef, { active: editingPayment !== null })'],
  ];

  for (const [file, call] of dialogs) {
    it(`${file.split('/').pop()}: ${call}`, () => {
      const source = readFileSync(new URL(file, import.meta.url), 'utf8');
      const panelRef = call.slice('useDialogFocus('.length).split(/[,)]/)[0];
      expect(source).toContain(call);
      expect(source).toContain(`ref={${panelRef}}`);
      expect(source).toContain('tabIndex={-1}');
      expect(source).toContain("outline: 'none'");
    });
  }

  it('LedgerDeleteDialog starts on Keep ledger, never on the delete button', () => {
    const source = readFileSync(new URL('../components/LedgerDeleteDialog.tsx', import.meta.url), 'utf8');
    const refAt = source.indexOf('ref={keepRef}');
    expect(refAt).toBeGreaterThan(-1);
    expect(source.slice(refAt, source.indexOf('</button>', refAt))).toContain('Keep ledger');
  });
});
