import fs from 'node:fs';
import path from 'node:path';
import { renderToString } from 'react-dom/server';
import { createElement } from 'react';
import { describe, expect, it } from 'vitest';
import KeptDraftNotice from '../components/KeptDraftNotice';
import type { LedgerCreate } from '../types/api';
import {
  LEDGER_NOTICE_TITLE,
  LEDGER_SAVE_LABEL,
  NEW_LEDGER_DRAFT_FORM,
  emptyLedgerForm,
  hasRealLedgerInput,
  ledgerDraftFrom,
  ledgerDraftSnapshot,
  restoreLedgerDraft,
  type LedgerDraft,
} from './ledgerDraft';
import {
  clearAllFormDrafts,
  clearFormDraft,
  FORM_DRAFT_MAX_AGE_MS,
  formDraftKey,
  readFormDraft,
  writeFormDraft,
  type ListableStorage,
} from './formDraft';
import type { OpeningBalanceSide } from './openingBalance';

function fakeStorage(): ListableStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => { data.set(key, value); },
    removeItem: (key) => { data.delete(key); },
    get length() { return data.size; },
    key: (index) => Array.from(data.keys())[index] ?? null,
  };
}

const formWith = (over: Partial<LedgerCreate> = {}): LedgerCreate => ({ ...emptyLedgerForm(), ...over });
const draftOf = (over: Partial<LedgerCreate> = {}, side: OpeningBalanceSide = 'debit') => ledgerDraftFrom(formWith(over), side);

const filled = (): LedgerDraft => draftOf({
  name: 'Sharma Traders',
  address: '12 MG Road, Pune',
  gst: '27ABCDE1234F1Z0',
  pan: 'ABCDE1234F',
  party_type: 'firm',
  tcs_declaration_received: true,
  opening_balance: -1500.5,
  phone_number: '+91 9876543210',
  email: 'accounts@example.com',
  website: 'https://www.example.com',
  bank_name: 'HDFC Bank',
  branch_name: 'Bandra West',
  account_name: 'Sharma Traders',
  account_number: '123456789012',
  ifsc_code: 'HDFC0001234',
}, 'credit');

describe('what is kept', () => {
  it('uses its own key, one per user and company', () => {
    expect(NEW_LEDGER_DRAFT_FORM).toBe('ledger:new');
    expect(formDraftKey(7, 3, NEW_LEDGER_DRAFT_FORM)).toBe('form_draft:7:3:ledger:new');
    expect(formDraftKey(8, 3, NEW_LEDGER_DRAFT_FORM)).not.toBe(formDraftKey(7, 3, NEW_LEDGER_DRAFT_FORM));
    expect(formDraftKey(7, 4, NEW_LEDGER_DRAFT_FORM)).not.toBe(formDraftKey(7, 3, NEW_LEDGER_DRAFT_FORM));
    expect(formDraftKey(null, 3, NEW_LEDGER_DRAFT_FORM)).toBeNull();
    expect(formDraftKey(7, null, NEW_LEDGER_DRAFT_FORM)).toBeNull();
  });

  it('keeps every typed and picked field, exactly as typed', () => {
    const draft = filled();
    expect(draft).toEqual({
      name: 'Sharma Traders',
      address: '12 MG Road, Pune',
      gst: '27ABCDE1234F1Z0',
      pan: 'ABCDE1234F',
      party_type: 'firm',
      tcs_declaration_received: true,
      opening_balance: -1500.5,
      openingBalanceSide: 'credit',
      phone_number: '+91 9876543210',
      email: 'accounts@example.com',
      website: 'https://www.example.com',
      bank_name: 'HDFC Bank',
      branch_name: 'Bandra West',
      account_name: 'Sharma Traders',
      account_number: '123456789012',
      ifsc_code: 'HDFC0001234',
    });
    // A half-typed name with its trailing space comes back as it was left.
    expect(draftOf({ name: 'Sharma ' }).name).toBe('Sharma ');
  });
});

describe('what counts as real input', () => {
  it('an untouched form does not', () => {
    expect(hasRealLedgerInput(draftOf())).toBe(false);
  });

  it('a party type, the TCS tick or the opening balance side alone do not', () => {
    expect(hasRealLedgerInput(draftOf({ party_type: 'company' }))).toBe(false);
    expect(hasRealLedgerInput(draftOf({ tcs_declaration_received: true }))).toBe(false);
    expect(hasRealLedgerInput(draftOf({}, 'credit'))).toBe(false);
    expect(hasRealLedgerInput(draftOf({ opening_balance: 0 }))).toBe(false);
  });

  it('anything typed, or an opening balance amount, does', () => {
    expect(hasRealLedgerInput(draftOf({ name: 'S' }))).toBe(true);
    expect(hasRealLedgerInput(draftOf({ phone_number: '98' }))).toBe(true);
    expect(hasRealLedgerInput(draftOf({ gst: '27A' }))).toBe(true);
    expect(hasRealLedgerInput(draftOf({ account_number: '123' }))).toBe(true);
    expect(hasRealLedgerInput(draftOf({ opening_balance: 500 }))).toBe(true);
    expect(hasRealLedgerInput(draftOf({ opening_balance: -500 }, 'credit'))).toBe(true);
  });

  it('spaces alone do not', () => {
    expect(hasRealLedgerInput(draftOf({ name: '   ', address: ' ' }))).toBe(false);
  });

  it('the snapshot is equal exactly when nothing changed', () => {
    expect(ledgerDraftSnapshot(filled())).toBe(ledgerDraftSnapshot(filled()));
    expect(ledgerDraftSnapshot(filled())).not.toBe(ledgerDraftSnapshot(draftOf({ name: 'Other' })));
    expect(ledgerDraftSnapshot(draftOf({ name: 'S' }, 'debit')))
      .not.toBe(ledgerDraftSnapshot(draftOf({ name: 'S' }, 'credit')));
  });
});

describe('restoring', () => {
  it('brings back the whole form and the opening balance side', () => {
    const restored = restoreLedgerDraft(filled());
    expect(restored?.openingBalanceSide).toBe('credit');
    expect(restored?.form).toEqual({
      name: 'Sharma Traders',
      address: '12 MG Road, Pune',
      gst: '27ABCDE1234F1Z0',
      pan: 'ABCDE1234F',
      party_type: 'firm',
      tcs_declaration_received: true,
      opening_balance: -1500.5,
      phone_number: '+91 9876543210',
      email: 'accounts@example.com',
      website: 'https://www.example.com',
      bank_name: 'HDFC Bank',
      branch_name: 'Bandra West',
      account_name: 'Sharma Traders',
      account_number: '123456789012',
      ifsc_code: 'HDFC0001234',
    });
  });

  it('keeps the picked side while the amount box is blank, and follows the amount otherwise', () => {
    expect(restoreLedgerDraft(draftOf({ name: 'S' }, 'credit'))?.openingBalanceSide).toBe('credit');
    // A hand-edited draft cannot disagree with its own signed amount.
    expect(restoreLedgerDraft({ ...draftOf({ name: 'S', opening_balance: 500 }), openingBalanceSide: 'credit' })
      ?.openingBalanceSide).toBe('debit');
  });

  it('a zero opening balance comes back blank, as typing 0 leaves it', () => {
    const restored = restoreLedgerDraft(draftOf({ name: 'S', opening_balance: 0 }));
    expect(restored?.form.opening_balance).toBeNull();
  });

  it('gives nothing when nothing real is in it', () => {
    expect(restoreLedgerDraft(draftOf())).toBeNull();
    expect(restoreLedgerDraft(draftOf({ party_type: 'firm', tcs_declaration_received: true }, 'credit'))).toBeNull();
  });

  it('rejects text that is not a draft', () => {
    expect(restoreLedgerDraft(null)).toBeNull();
    expect(restoreLedgerDraft('Sharma')).toBeNull();
    expect(restoreLedgerDraft({ name: 'Sharma' })).toBeNull();
    expect(restoreLedgerDraft({ ...filled(), opening_balance: '1500' })).toBeNull();
    expect(restoreLedgerDraft({ ...filled(), opening_balance: Number.NaN })).toBeNull();
    expect(restoreLedgerDraft({ ...filled(), openingBalanceSide: 'both' })).toBeNull();
    expect(restoreLedgerDraft({ ...filled(), tcs_declaration_received: 'yes' })).toBeNull();
  });

  it('an unknown party type and unknown fields never come back', () => {
    const restored = restoreLedgerDraft({ ...filled(), party_type: 'trust', surprise: 'x' });
    expect(restored?.form.party_type).toBeNull();
    expect(JSON.stringify(restored)).not.toContain('surprise');
    expect(restored && 'openingBalanceSide' in restored.form).toBe(false);
  });
});

describe('keeping, expiry, save, Start fresh, logout and Cancel', () => {
  const key = formDraftKey(7, 3, NEW_LEDGER_DRAFT_FORM);
  const draft = filled();

  it('saves and reads back, with the time it was saved', () => {
    const storage = fakeStorage();
    writeFormDraft(key, draft, storage, 1000);
    expect(readFormDraft<LedgerDraft>(key, storage, 2000)).toEqual({ savedAt: 1000, value: draft });
    // Another user or company never sees it.
    expect(readFormDraft(formDraftKey(8, 3, NEW_LEDGER_DRAFT_FORM), storage, 2000)).toBeNull();
    expect(readFormDraft(formDraftKey(7, 4, NEW_LEDGER_DRAFT_FORM), storage, 2000)).toBeNull();
  });

  it('malformed stored text reads as no draft, without crashing', () => {
    const storage = fakeStorage();
    storage.setItem(key as string, 'not json');
    expect(readFormDraft(key, storage, 2000)).toBeNull();
    storage.setItem(key as string, JSON.stringify({ savedAt: 'soon', value: draft }));
    expect(readFormDraft(key, storage, 2000)).toBeNull();
  });

  it('is dropped after 7 days, kept at 7 days', () => {
    const storage = fakeStorage();
    writeFormDraft(key, draft, storage, 1000);
    expect(readFormDraft(key, storage, 1000 + FORM_DRAFT_MAX_AGE_MS)).not.toBeNull();
    expect(readFormDraft(key, storage, 1000 + FORM_DRAFT_MAX_AGE_MS + 1)).toBeNull();
    expect(storage.data.size).toBe(0);
  });

  it('logout clears it with every other kept draft', () => {
    const storage = fakeStorage();
    writeFormDraft(key, draft, storage);
    writeFormDraft(formDraftKey(7, 3, 'invoice:new'), { a: 1 }, storage);
    clearAllFormDrafts(storage);
    expect(storage.data.size).toBe(0);
  });

  it('a form with no real input clears the draft it replaces (what the page does on its write)', () => {
    const storage = fakeStorage();
    writeFormDraft(key, draft, storage);
    const emptied = draftOf();
    if (!hasRealLedgerInput(emptied)) clearFormDraft(key, storage);
    expect(storage.data.size).toBe(0);
  });

  describe('the page', () => {
    const page = fs.readFileSync(path.resolve(__dirname, '../pages/LedgerCreatePage.tsx'), 'utf8');
    const block = (name: string) => {
      const start = page.indexOf(`function ${name}(`);
      expect(start, name).toBeGreaterThan(0);
      return page.slice(start, page.indexOf('\n  }\n', start));
    };

    it('keeps nothing on the edit page: no key, so nothing is read, written or cleared', () => {
      expect(page).toContain('const draftKey = editingLedgerId ? null : formDraftKey(draftUserId, activeCompanyId(), NEW_LEDGER_DRAFT_FORM);');
    });

    it('never overwrites typing that started before the user id arrived', () => {
      expect(page).toContain('if (hasRealLedgerInput(currentDraft)) { setDraftSettled(true); return; }');
    });

    it('Save clears the draft, only after a new ledger is created, and stops later writes', () => {
      const created = page.slice(page.indexOf("await api.post<Ledger>('/ledgers/', payload);"), page.indexOf("navigate('/ledgers', { state: { success: 'Ledger created successfully.' } });"));
      expect(created).toContain('draftDoneRef.current = true;');
      expect(created).toContain('clearFormDraft(draftKey, localDraftStorage());');
      const updated = page.slice(page.indexOf('await api.put<Ledger>'), page.indexOf("await api.post<Ledger>('/ledgers/', payload);"));
      expect(updated).not.toContain('clearFormDraft');
      expect(block('flushDraft')).toContain('draftDoneRef.current');
    });

    it('Start fresh clears the draft and the notice, and focuses the name box', () => {
      const body = block('startFresh');
      expect(body).toContain('clearFormDraft(draftKey, localDraftStorage());');
      expect(body).toContain('setKeptNotice(null);');
      expect(body).toContain("document.getElementById('ledger-name')?.focus();");
    });

    it('Cancel clears nothing, and leaving writes the last edit', () => {
      expect(page).toContain("onClick={() => navigate('/ledgers')}");
      const unmount = page.slice(page.indexOf('const onPageHide = () => flushDraft();'), page.indexOf('/* The notice goes as soon'));
      expect(unmount).toContain('flushDraft();');
      expect(unmount).not.toContain('clearFormDraft');
      expect(page).not.toContain('confirm(');
    });

    it('shows the notice every time a kept draft fills the form, and hides it once the form changes', () => {
      expect(page).not.toContain('keptDraftsShown');
      expect(page).toContain('setKeptNotice({ savedAt: kept.savedAt, snapshot });');
      expect(page).toContain('!keptNoticeStays(keptNotice.snapshot, currentDraftSnapshot, draftKey !== null)');
    });
  });
});

describe('the notice', () => {
  const html = (savedAt: number) => renderToString(createElement(KeptDraftNotice, {
    title: LEDGER_NOTICE_TITLE,
    savedAt,
    saveLabel: LEDGER_SAVE_LABEL,
    droppedItems: 0,
    customerDropped: false,
    onStartFresh: () => {},
  }));

  it('has the agreed wording, with the form\'s real Save button label', () => {
    const out = html(Date.now());
    expect(LEDGER_NOTICE_TITLE).toBe('We kept your unfinished ledger');
    expect(out).toContain('We kept your unfinished ledger');
    expect(out).toContain('Check it, then tap <strong>Create ledger</strong>.');
    expect(out).toContain('Start fresh');
    expect(out).toContain('data-testid="kept-draft-notice"');
    expect(out).toContain('link-button--tap');
    expect(out).toContain('role="status"');
    const page = fs.readFileSync(path.resolve(__dirname, '../pages/LedgerCreatePage.tsx'), 'utf8');
    expect(page).toContain(": (editingLedgerId ? 'Update ledger' : LEDGER_SAVE_LABEL)}");
  });

  it('renders again for the same draft on a second open', () => {
    const savedAt = Date.now() - 3 * 60 * 60 * 1000;
    expect(html(savedAt)).toBe(html(savedAt));
    expect(html(savedAt)).toContain('We kept your unfinished ledger');
  });
});
