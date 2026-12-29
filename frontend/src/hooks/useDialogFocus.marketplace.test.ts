import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('marketplace dialogs keep keyboard focus inside (issue 1198)', () => {
  const dialogs = [
    ['../pages/marketplace/components/BuyNowModal.tsx', 'useDialogFocus(panelRef, { initialFocus: quantityRef })'],
    ['../pages/marketplace/components/ListingFormModal.tsx', 'useDialogFocus(panelRef, { initialFocus: priceRef })'],
    ['../pages/marketplace/components/RejectOrderModal.tsx', 'useDialogFocus(panelRef, { initialFocus: selectRef })'],
    ['../pages/marketplace/components/OrderDetailModal.tsx', 'useDialogFocus(panelRef)'],
    ['../components/usePublishToMarketplace.tsx', 'useDialogFocus(loadingPanelRef, { active: open && !resolvedProduct })'],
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

  it('the forms leave their first field to the hook, so a phone does not open the keyboard', () => {
    for (const name of ['BuyNowModal', 'ListingFormModal', 'RejectOrderModal']) {
      const source = readFileSync(new URL(`../pages/marketplace/components/${name}.tsx`, import.meta.url), 'utf8');
      expect(source).not.toContain('.focus()');
    }
  });
});
