import { describe, expect, it } from 'vitest';
import { clearAllFormDrafts, clearFormDraft, clearOtherUsersFormDrafts, FORM_DRAFT_MAX_AGE_MS, formDraftKey, readFormDraft, writeFormDraft, type ListableStorage } from './formDraft';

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

const throwing: ListableStorage = {
  getItem: () => { throw new Error('blocked'); },
  setItem: () => { throw new Error('full'); },
  removeItem: () => { throw new Error('blocked'); },
  length: 1,
  key: () => { throw new Error('blocked'); },
};

describe('formDraftKey', () => {
  it('keys a draft by user, company and form', () => {
    expect(formDraftKey(7, 3, 'invoice:new')).toBe('form_draft:7:3:invoice:new');
  });
  it('has no key until the user and the company are known', () => {
    expect(formDraftKey(null, 3, 'invoice:new')).toBeNull();
    expect(formDraftKey(7, null, 'invoice:new')).toBeNull();
  });
});

describe('read and write', () => {
  const key = formDraftKey(7, 3, 'invoice:new');

  it('reads back what was written, with the time it was saved', () => {
    const storage = fakeStorage();
    writeFormDraft(key, { notes: 'hello' }, storage, 1000);
    expect(readFormDraft(key, storage, 2000)).toEqual({ savedAt: 1000, value: { notes: 'hello' } });
  });

  it('gives nothing for another user or company', () => {
    const storage = fakeStorage();
    writeFormDraft(key, { notes: 'hello' }, storage, 1000);
    expect(readFormDraft(formDraftKey(8, 3, 'invoice:new'), storage, 2000)).toBeNull();
    expect(readFormDraft(formDraftKey(7, 4, 'invoice:new'), storage, 2000)).toBeNull();
  });

  it.each(['{not json', 'null', '[]', '"text"', '{"savedAt":"x","value":{}}', '{"savedAt":1}', '{"savedAt":1,"value":[]}'])('gives nothing for %s', (raw) => {
    const storage = fakeStorage();
    storage.setItem(key as string, raw);
    expect(readFormDraft(key, storage, 2000)).toBeNull();
  });

  it('gives nothing, and does not crash, when storage throws or is missing', () => {
    expect(readFormDraft(key, throwing)).toBeNull();
    expect(() => writeFormDraft(key, { a: 1 }, throwing)).not.toThrow();
    expect(() => clearFormDraft(key, throwing)).not.toThrow();
    expect(() => clearAllFormDrafts(throwing)).not.toThrow();
    expect(readFormDraft(key, null)).toBeNull();
    expect(() => writeFormDraft(key, { a: 1 }, null)).not.toThrow();
  });

  it('drops a draft older than 7 days and removes it', () => {
    const storage = fakeStorage();
    writeFormDraft(key, { a: 1 }, storage, 0);
    expect(readFormDraft(key, storage, FORM_DRAFT_MAX_AGE_MS)).not.toBeNull();
    expect(readFormDraft(key, storage, FORM_DRAFT_MAX_AGE_MS + 1)).toBeNull();
    expect(storage.data.size).toBe(0);
  });

  it('clear removes the draft', () => {
    const storage = fakeStorage();
    writeFormDraft(key, { a: 1 }, storage, 1000);
    clearFormDraft(key, storage);
    expect(readFormDraft(key, storage, 2000)).toBeNull();
  });
});

describe('clearAllFormDrafts', () => {
  it('removes every kept draft and nothing else', () => {
    const storage = fakeStorage();
    writeFormDraft(formDraftKey(7, 3, 'invoice:new'), { a: 1 }, storage);
    writeFormDraft(formDraftKey(8, 4, 'invoice:new'), { a: 1 }, storage);
    storage.setItem('token', 'keep');
    clearAllFormDrafts(storage);
    expect(Array.from(storage.data.keys())).toEqual(['token']);
  });
});

describe('clearAllFormDrafts and the purchase draft (#870, step 2)', () => {
  it('Logout clears the purchase draft along with the sales one', () => {
    const storage = fakeStorage();
    writeFormDraft(formDraftKey(7, 3, 'invoice:new'), { a: 1 }, storage);
    writeFormDraft(formDraftKey(7, 3, 'invoice:new:purchase'), { a: 1 }, storage);
    storage.setItem('token', 'keep');
    clearAllFormDrafts(storage);
    expect(Array.from(storage.data.keys())).toEqual(['token']);
  });
});

describe('clearAllFormDrafts and the quotation and proforma drafts (#870, step 3)', () => {
  it('Logout clears both new drafts along with the others', () => {
    const storage = fakeStorage();
    writeFormDraft(formDraftKey(7, 3, 'invoice:new'), { a: 1 }, storage);
    writeFormDraft(formDraftKey(7, 3, 'invoice:new:quotation'), { a: 1 }, storage);
    writeFormDraft(formDraftKey(7, 3, 'invoice:new:proforma'), { a: 1 }, storage);
    storage.setItem('token', 'keep');
    clearAllFormDrafts(storage);
    expect(Array.from(storage.data.keys())).toEqual(['token']);
  });

  it('another user\'s offer drafts go, this user\'s stay', () => {
    const storage = fakeStorage();
    for (const user of [7, 8]) {
      writeFormDraft(formDraftKey(user, 3, 'invoice:new:quotation'), { a: 1 }, storage);
      writeFormDraft(formDraftKey(user, 3, 'invoice:new:proforma'), { a: 1 }, storage);
    }
    clearOtherUsersFormDrafts(storage, 7);
    expect(Array.from(storage.data.keys()).sort()).toEqual(['form_draft:7:3:invoice:new:proforma', 'form_draft:7:3:invoice:new:quotation']);
  });
});

describe('clearOtherUsersFormDrafts', () => {
  it("keeps this user's drafts in every company and removes everyone else's", () => {
    const storage = fakeStorage();
    writeFormDraft(formDraftKey(7, 3, 'invoice:new'), { a: 1 }, storage);
    writeFormDraft(formDraftKey(7, 4, 'invoice:new'), { a: 1 }, storage);
    writeFormDraft(formDraftKey(8, 3, 'invoice:new'), { a: 1 }, storage);
    /* User 70 starts with "7" but is someone else. */
    writeFormDraft(formDraftKey(70, 3, 'invoice:new'), { a: 1 }, storage);
    storage.setItem('token', 'keep');
    clearOtherUsersFormDrafts(storage, 7);
    expect(Array.from(storage.data.keys()).sort()).toEqual(['form_draft:7:3:invoice:new', 'form_draft:7:4:invoice:new', 'token']);
  });

  it('keeps the purchase draft too (#870, step 2)', () => {
    const storage = fakeStorage();
    writeFormDraft(formDraftKey(7, 3, 'invoice:new:purchase'), { a: 1 }, storage);
    writeFormDraft(formDraftKey(8, 3, 'invoice:new:purchase'), { a: 1 }, storage);
    clearOtherUsersFormDrafts(storage, 7);
    expect(Array.from(storage.data.keys())).toEqual(['form_draft:7:3:invoice:new:purchase']);
  });

  it('does nothing without a user, and never throws', () => {
    const storage = fakeStorage();
    writeFormDraft(formDraftKey(8, 3, 'invoice:new'), { a: 1 }, storage);
    clearOtherUsersFormDrafts(storage, null);
    expect(storage.data.size).toBe(1);
    expect(() => clearOtherUsersFormDrafts(null, 7)).not.toThrow();
  });
});
