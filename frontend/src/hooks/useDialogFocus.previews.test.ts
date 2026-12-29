import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('preview dialogs keep keyboard focus inside (issue 1198)', () => {
  const dialogs = [
    ['../components/CreditNotePreview.tsx', 'useDialogFocus(panelRef)'],
    ['../components/DeliveryChallanPreview.tsx', 'useDialogFocus(panelRef)'],
    ['../components/QuotationPreview.tsx', 'useDialogFocus(panelRef)'],
    ['../components/PaymentReceiptPreview.tsx', 'useDialogFocus(panelRef)'],
    ['../components/StatementPreview.tsx', 'useDialogFocus(panelRef)'],
    ['../components/InvoiceDesignPreview.tsx', 'useDialogFocus(panelRef)'],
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
});
