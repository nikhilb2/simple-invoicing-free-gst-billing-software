/**
 * An unfinished form kept in the browser (#870), so leaving the page or
 * refreshing does not lose what was typed.
 *
 * The storage is passed in: the composer keeps its draft in `localStorage` (a
 * bill started on a phone has to survive a new tab), and a later form can
 * choose `sessionStorage`. No DOM here, so the module runs in the Node tests.
 */

export type DraftStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
/** What logout needs on top: to walk every key. */
export type ListableStorage = DraftStorage & Pick<Storage, 'length' | 'key'>;

export const FORM_DRAFT_PREFIX = 'form_draft:';
/** A kept draft older than this is dropped on the next read. */
export const FORM_DRAFT_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export type FormDraft<T> = { savedAt: number; value: T };

/** One draft per user, company and form, so switching either never shows another's bill. */
export function formDraftKey(userId: number | string | null, companyId: number | string | null, form: string): string | null {
  if (userId === null || userId === undefined || userId === '' || companyId === null || companyId === undefined || companyId === '') return null;
  return `${FORM_DRAFT_PREFIX}${userId}:${companyId}:${form}`;
}

export function readFormDraft<T>(
  key: string | null,
  storage: DraftStorage | null,
  now: number = Date.now(),
  maxAgeMs: number = FORM_DRAFT_MAX_AGE_MS,
): FormDraft<T> | null {
  if (!key || !storage) return null;
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const { savedAt, value } = parsed as { savedAt?: unknown; value?: unknown };
    if (typeof savedAt !== 'number' || !Number.isFinite(savedAt)) return null;
    if (value === null || typeof value !== 'object' || Array.isArray(value)) return null;
    if (now - savedAt > maxAgeMs) {
      clearFormDraft(key, storage);
      return null;
    }
    return { savedAt, value: value as T };
  } catch {
    return null;
  }
}

export function writeFormDraft(key: string | null, value: object, storage: DraftStorage | null, now: number = Date.now()): void {
  if (!key || !storage) return;
  try {
    storage.setItem(key, JSON.stringify({ savedAt: now, value }));
  } catch {
    /* Storage full or blocked: the form still works, it just isn't kept. */
  }
}

export function clearFormDraft(key: string | null, storage: DraftStorage | null): void {
  if (!key || !storage) return;
  try {
    storage.removeItem(key);
  } catch {
    /* Nothing to clear. */
  }
}

function clearFormDraftsWhere(storage: ListableStorage | null, drop: (key: string) => boolean): void {
  if (!storage) return;
  try {
    const keys: string[] = [];
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i);
      if (key && key.startsWith(FORM_DRAFT_PREFIX) && drop(key)) keys.push(key);
    }
    keys.forEach((key) => storage.removeItem(key));
  } catch {
    /* Nothing to clear. */
  }
}

/** Every kept draft, whoever's it is: a shared computer keeps nothing after Logout. */
export function clearAllFormDrafts(storage: ListableStorage | null): void {
  clearFormDraftsWhere(storage, () => true);
}

/**
 * Every kept draft that isn't this user's. A session the server ended keeps its
 * drafts for when the same person signs in again; whoever signs in next on the
 * browser, if it's someone else, makes them go.
 */
export function clearOtherUsersFormDrafts(storage: ListableStorage | null, userId: number | string | null): void {
  if (userId === null || userId === undefined || userId === '') return;
  const own = `${FORM_DRAFT_PREFIX}${userId}:`;
  clearFormDraftsWhere(storage, (key) => !key.startsWith(own));
}

export function localDraftStorage(): ListableStorage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}
