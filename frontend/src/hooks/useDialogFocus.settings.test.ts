import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('settings dialogs keep keyboard focus inside (issue 1198)', () => {
  const dialogs = [
    ['../pages/ApiKeysPage.tsx', 'useDialogFocus(panelRef)'],
    ['../pages/SmtpSettingsPage.tsx', 'useDialogFocus(panelRef)'],
    ['../pages/BackupsPage.tsx', 'useDialogFocus(restorePanelRef, { active: showRestoreDialog })'],
    ['../components/ShortcutCheatSheet.tsx', 'useDialogFocus(panelRef)'],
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

  it('both dialogs on the API keys and SMTP pages use it, and leave the first field to the hook', () => {
    for (const file of ['../pages/ApiKeysPage.tsx', '../pages/SmtpSettingsPage.tsx']) {
      const source = readFileSync(new URL(file, import.meta.url), 'utf8');
      expect(source.match(/aria-modal="true"/g)).toHaveLength(2);
      expect(source.match(/useDialogFocus\(panelRef\)/g)).toHaveLength(2);
      expect(source.match(/ref=\{panelRef\}/g)).toHaveLength(2);
      // Focusing a field directly would open the keyboard on a phone.
      expect(source).not.toContain('autoFocus');
      expect(source).not.toContain('.focus()');
    }
  });
});
