import { describe, expect, it, test } from 'vitest';
import type { CompanyProfile } from '../types/api';
import { clearSetupDraft, COMPANY_GSTIN_PATH, companyCheck, companyFocusField, companyFormCurrency, hasCompanyAddress, isCompanyConfigured, missingCompanyFields, isCompanyFormDirty, isCompanySetupRequired, leavesSetupPage, pickSetupNamePrefill, readSetupDraft, setupRouteAction, writeSetupDraft } from './companySetup';

describe('company form currency', () => {
  test.each([null, undefined, ''])('defaults a missing currency (%s) to INR', (currency) => {
    expect(companyFormCurrency(currency)).toBe('INR');
  });

  test.each(['USD', 'EUR', 'INR'])('keeps an explicitly saved %s', (currency) => {
    expect(companyFormCurrency(currency)).toBe(currency);
  });
});

describe('isCompanySetupRequired', () => {
  const conflict = Object.assign(new Error('x'), {
    isAxiosError: true,
    response: { status: 409, data: { detail: { code: 'company_required' } } },
  });

  test('required on a company_required conflict', () => {
    expect(isCompanySetupRequired(undefined, conflict)).toBe(true);
  });
  test('required for a profile with no name', () => {
    expect(isCompanySetupRequired({ name: ' ' } as CompanyProfile, null)).toBe(true);
  });
  test('not required once a company is named', () => {
    expect(isCompanySetupRequired({ name: 'Acme' } as CompanyProfile, null)).toBe(false);
  });
  test('does not block while loading or on unrelated failures', () => {
    expect(isCompanySetupRequired(undefined, null, true)).toBe(false);
    expect(isCompanySetupRequired(undefined, new Error('network'))).toBe(false);
  });
});

describe('companyCheck (#1733)', () => {
  const axiosError = (status: number, detail: unknown = 'x') =>
    Object.assign(new Error('x'), { isAxiosError: true, response: { status, data: { detail } } });
  const conflict = axiosError(409, { code: 'company_required' });
  const network = Object.assign(new Error('Network Error'), { isAxiosError: true });
  const named = { name: 'Sharma General Store' } as CompanyProfile;

  test.each([
    ['a 409', conflict],
    ['a 500', axiosError(500)],
    ['a network error', network],
    ['a 401', axiosError(401)],
  ])('keeps a named profile after a refetch fails with %s', (_label, error) => {
    expect(companyCheck({ data: named, error, pending: false })).toBe('has-company');
  });

  test('sends to setup only when the first answer says there is no company', () => {
    expect(companyCheck({ data: undefined, error: conflict, pending: false })).toBe('no-company');
    expect(companyCheck({ data: { name: '  ' }, error: null, pending: false })).toBe('no-company');
  });

  test('a 401 with nothing loaded is the session ending, not "no company" (#1098)', () => {
    expect(companyCheck({ data: undefined, error: axiosError(401), pending: false })).toBe('signed-out');
  });

  test('a 409 with another code is a failed load, not setup', () => {
    expect(companyCheck({ data: undefined, error: axiosError(409, { code: 'other' }), pending: false })).toBe('load-failed');
  });

  test('loading for up to the time limit, then Try again', () => {
    expect(companyCheck({ data: undefined, error: null, pending: true })).toBe('loading');
    expect(companyCheck({ data: undefined, error: null, pending: true, timedOut: true })).toBe('load-failed');
  });

  test('any other failure of the first load offers Try again', () => {
    expect(companyCheck({ data: undefined, error: axiosError(500), pending: false })).toBe('load-failed');
    expect(companyCheck({ data: undefined, error: network, pending: false })).toBe('load-failed');
  });

  test('an answer that is not a profile is a failure, never "no company"', () => {
    expect(companyCheck({ data: '<!doctype html><html></html>', error: null, pending: false })).toBe('load-failed');
    expect(companyCheck({ data: null, error: null, pending: false })).toBe('load-failed');
  });

  test('no answer and no error yet (a paused query) is still loading', () => {
    expect(companyCheck({ data: undefined, error: null, pending: false })).toBe('loading');
  });
});

describe('leavesSetupPage (#1733)', () => {
  test('a named company on ?setup=required goes to the composer', () => {
    expect(leavesSetupPage(true, 'has-company', false)).toBe(true);
  });
  test('not once this visit has shown the setup form: saving it moves on by itself', () => {
    expect(leavesSetupPage(true, 'has-company', true)).toBe(false);
  });
  test('not without ?setup=required, and not without a company', () => {
    expect(leavesSetupPage(false, 'has-company', false)).toBe(false);
    expect(leavesSetupPage(true, 'no-company', false)).toBe(false);
    expect(leavesSetupPage(true, 'loading', false)).toBe(false);
  });
});

describe('isCompanyConfigured — falsey or incomplete profiles are not configured', () => {
  test('null profile', () => {
    expect(isCompanyConfigured(null)).toBe(false);
  });

  test('undefined profile', () => {
    expect(isCompanyConfigured(undefined)).toBe(false);
  });

  test('empty company name', () => {
    const profile = { name: '' } as CompanyProfile;
    expect(isCompanyConfigured(profile)).toBe(false);
  });

  test('whitespace-only company name', () => {
    const profile = { name: '   ' } as CompanyProfile;
    expect(isCompanyConfigured(profile)).toBe(false);
  });

  test('profile object without name property', () => {
    const profile = {} as unknown as CompanyProfile;
    expect(isCompanyConfigured(profile)).toBe(false);
  });
});

describe('isCompanyConfigured — valid profiles are configured', () => {
  test('profile with a real company name', () => {
    const profile = { name: 'Acme Corporation' } as CompanyProfile;
    expect(isCompanyConfigured(profile)).toBe(true);
  });

  test('profile with leading and trailing whitespace around name', () => {
    const profile = { name: '  Global Logistics Ltd  ' } as CompanyProfile;
    expect(isCompanyConfigured(profile)).toBe(true);
  });
});

describe('company setup draft', () => {
  function memoryStorage() {
    const data = new Map<string, string>();
    return {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => void data.set(key, value),
      removeItem: (key: string) => void data.delete(key),
    };
  }

  test('a saved draft comes back for the same person only', () => {
    const storage = memoryStorage();
    writeSetupDraft('a@example.com', { name: 'Sonu Bags', address: 'Main road' }, storage);
    expect(readSetupDraft('a@example.com', storage)).toEqual({ name: 'Sonu Bags', address: 'Main road' });
    expect(readSetupDraft('b@example.com', storage)).toBeNull();
  });

  test('clearing it, or having no signed-in person, gives nothing back', () => {
    const storage = memoryStorage();
    writeSetupDraft('a@example.com', { name: 'X' }, storage);
    clearSetupDraft('a@example.com', storage);
    expect(readSetupDraft('a@example.com', storage)).toBeNull();
    writeSetupDraft(null, { name: 'X' }, storage);
    expect(readSetupDraft(null, storage)).toBeNull();
  });

  test('a corrupt or unreadable draft is ignored, not thrown', () => {
    const storage = memoryStorage();
    storage.setItem('company_setup_draft:a@example.com', '{not json');
    expect(readSetupDraft('a@example.com', storage)).toBeNull();
    storage.setItem('company_setup_draft:a@example.com', '[1,2]');
    expect(readSetupDraft('a@example.com', storage)).toBeNull();
    const broken = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('full'); }, removeItem: () => { throw new Error('blocked'); } };
    expect(readSetupDraft('a@example.com', broken)).toBeNull();
    expect(() => writeSetupDraft('a@example.com', { name: 'X' }, broken)).not.toThrow();
    expect(() => clearSetupDraft('a@example.com', broken)).not.toThrow();
  });
});

describe('isCompanyFormDirty', () => {
  const saved = { name: 'Sharma Electricals', address: 'Pune', show_sku_on_pdf: false };
  it('is clean when nothing changed', () => {
    expect(isCompanyFormDirty(saved, { ...saved })).toBe(false);
  });
  it('sees a typed change', () => {
    expect(isCompanyFormDirty(saved, { ...saved, address: 'Pune 411030' })).toBe(true);
  });
  it('sees a ticked box', () => {
    expect(isCompanyFormDirty(saved, { ...saved, show_sku_on_pdf: true })).toBe(true);
  });
  it('is clean before the profile has loaded', () => {
    expect(isCompanyFormDirty(null, saved)).toBe(false);
  });
});

describe('missingCompanyFields', () => {
  test('first setup needs a name but can defer the address', () => {
    expect(missingCompanyFields({ name: 'Rao Traders', address: '' }, false)).toEqual({});
    expect(missingCompanyFields({ name: ' ', address: '' }, false)).toEqual({ name: 'Enter your business name.' });
  });
  test('names every blank required field at once', () => {
    expect(missingCompanyFields({ name: '', address: '  ' })).toEqual({
      name: 'Enter your business name.',
      address: 'Enter your business address. It is printed on every invoice.',
    });
  });
  test('only the field that is blank', () => {
    expect(Object.keys(missingCompanyFields({ name: 'Rao Traders', address: '' }))).toEqual(['address']);
  });
  test('nothing missing once both are filled', () => {
    expect(missingCompanyFields({ name: 'Rao Traders', address: '1 MG Road, Pune' })).toEqual({});
  });
});

test('address reminders only complete for a nonblank saved address', () => {
  for (const company of [null, undefined, { address: '' }, { address: '   ' }]) {
    expect(hasCompanyAddress(company)).toBe(false);
  }
  expect(hasCompanyAddress({ address: '  1 MG Road, Pune  ' })).toBe(true);
});

describe('pickSetupNamePrefill', () => {
  it('starts with the account name (Google, or the name confirmed at email sign-up)', () => {
    expect(pickSetupNamePrefill('Ravi Kumar', 'ravi@example.com', '')).toBe('Ravi Kumar');
    expect(pickSetupNamePrefill('  Ravi Kumar ', 'ravi@example.com', null)).toBe('Ravi Kumar');
    expect(pickSetupNamePrefill('Ravi Kumar', null, undefined)).toBe('Ravi Kumar');
  });

  it('leaves the field empty when there is no name', () => {
    expect(pickSetupNamePrefill('', 'ravi@example.com', '')).toBe('');
    expect(pickSetupNamePrefill('   ', 'ravi@example.com', '')).toBe('');
    expect(pickSetupNamePrefill(null, 'ravi@example.com', '')).toBe('');
  });

  it('leaves the field empty when the name is only the email (the backend fallback)', () => {
    expect(pickSetupNamePrefill('ravi@example.com', 'ravi@example.com', '')).toBe('');
    expect(pickSetupNamePrefill(' Ravi@Example.com ', 'ravi@example.com', '')).toBe('');
  });

  it('never overwrites a name already in the saved setup draft', () => {
    expect(pickSetupNamePrefill('Ravi Kumar', 'ravi@example.com', 'Kumar Mobiles')).toBe('Kumar Mobiles');
    // A blank draft name is nothing to keep.
    expect(pickSetupNamePrefill('Ravi Kumar', 'ravi@example.com', '  ')).toBe('Ravi Kumar');
  });
});

describe('setupRouteAction (the setup-only frame)', () => {
  it('draws the company page in the setup frame while there is no company', () => {
    expect(setupRouteAction('frame', true)).toBe('setup-frame');
  });

  it('sends the settings overview and Appearance to setup while there is no company', () => {
    expect(setupRouteAction('redirect', true)).toBe('redirect');
  });

  it('leaves every page in the normal app once a company exists', () => {
    expect(setupRouteAction('frame', false)).toBe('app');
    expect(setupRouteAction('redirect', false)).toBe('app');
  });
});

describe('companyFocusField', () => {
  test.each([
    ['gstin', 'gstin'],
    ['address', 'address'],
    [null, null],
    [undefined, null],
    ['', null],
    ['unknown', null],
  ])('maps ?focus=%s to %s', (focus, expected) => {
    expect(companyFocusField(focus)).toBe(expected);
  });

  it('keeps COMPANY_GSTIN_PATH aligned with ?focus=gstin', () => {
    expect(COMPANY_GSTIN_PATH).toBe('/settings/company?focus=gstin');
  });
});
