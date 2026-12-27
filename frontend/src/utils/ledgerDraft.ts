import type { LedgerCreate } from '../types/api';
import { openingBalanceSideFromValue, type OpeningBalanceSide } from './openingBalance';

/**
 * The unfinished new ledger kept for the form (#870).
 *
 * Every field the user typed or picked is kept, including the opening
 * balance side, so the form comes back as it was left. The edit page keeps
 * nothing: it starts from a saved record, as with bills and challans.
 */

/** The form key in `form_draft:<user>:<company>:<form>`. */
export const NEW_LEDGER_DRAFT_FORM = 'ledger:new';

/** The form's real Save button, which the notice names. */
export const LEDGER_SAVE_LABEL = 'Create ledger';

export const LEDGER_NOTICE_TITLE = 'We kept your unfinished ledger';

export type LedgerDraft = {
  name: string;
  address: string;
  gst: string;
  pan: string;
  party_type: string | null;
  tcs_declaration_received: boolean;
  opening_balance: number | null;
  openingBalanceSide: OpeningBalanceSide;
  phone_number: string;
  email: string;
  website: string;
  bank_name: string;
  branch_name: string;
  account_name: string;
  account_number: string;
  ifsc_code: string;
};

/** The blank form a new ledger starts from, and Start fresh returns to. */
export function emptyLedgerForm(): LedgerCreate {
  return {
    name: '',
    address: '',
    gst: '',
    pan: '',
    party_type: null,
    tcs_declaration_received: false,
    opening_balance: null,
    phone_number: '',
    email: '',
    website: '',
    bank_name: '',
    branch_name: '',
    account_name: '',
    account_number: '',
    ifsc_code: '',
  };
}

export function ledgerDraftFrom(form: LedgerCreate, openingBalanceSide: OpeningBalanceSide): LedgerDraft {
  return {
    name: form.name,
    address: form.address,
    gst: form.gst,
    pan: form.pan,
    party_type: form.party_type || null,
    tcs_declaration_received: Boolean(form.tcs_declaration_received),
    opening_balance: form.opening_balance,
    openingBalanceSide,
    phone_number: form.phone_number,
    email: form.email,
    website: form.website,
    bank_name: form.bank_name,
    branch_name: form.branch_name,
    account_name: form.account_name,
    account_number: form.account_number,
    ifsc_code: form.ifsc_code,
  };
}

/**
 * Real input: anything typed, or an opening balance amount. Picking only a
 * party type, the TCS tick or the opening balance side does not count, so
 * opening the form and leaving keeps nothing and shows no notice. Those
 * picks are still kept once there is real input beside them.
 */
export function hasRealLedgerInput(draft: LedgerDraft): boolean {
  const typed = [
    draft.name,
    draft.address,
    draft.gst,
    draft.pan,
    draft.phone_number,
    draft.email,
    draft.website,
    draft.bank_name,
    draft.branch_name,
    draft.account_name,
    draft.account_number,
    draft.ifsc_code,
  ];
  return typed.some((value) => value.trim() !== '')
    || (draft.opening_balance !== null && draft.opening_balance !== 0);
}

/** Equal for two drafts exactly when the user has changed nothing between them. */
export function ledgerDraftSnapshot(draft: LedgerDraft): string {
  return JSON.stringify(draft);
}

const PARTY_TYPES = new Set(['individual', 'huf', 'company', 'firm', 'other']);

function isDraftLike(value: unknown): value is LedgerDraft {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const v = value as Record<string, unknown>;
  const text = (field: unknown) => typeof field === 'string';
  return text(v.name)
    && text(v.address)
    && text(v.gst)
    && text(v.pan)
    && (v.party_type === null || text(v.party_type))
    && typeof v.tcs_declaration_received === 'boolean'
    && (v.opening_balance === null
      || (typeof v.opening_balance === 'number' && Number.isFinite(v.opening_balance)))
    && (v.openingBalanceSide === 'debit' || v.openingBalanceSide === 'credit')
    && text(v.phone_number)
    && text(v.email)
    && text(v.website)
    && text(v.bank_name)
    && text(v.branch_name)
    && text(v.account_name)
    && text(v.account_number)
    && text(v.ifsc_code);
}

export type RestoredLedger = {
  form: LedgerCreate;
  openingBalanceSide: OpeningBalanceSide;
};

/**
 * The form the draft makes now. Null when the stored value is not a draft,
 * or when nothing real is left in it. Unknown fields and an unknown party
 * type never come back, and a zero opening balance comes back as blank,
 * matching what typing 0 in the form does.
 */
export function restoreLedgerDraft(value: unknown): RestoredLedger | null {
  if (!isDraftLike(value)) return null;
  const openingBalance = value.opening_balance === 0 ? null : value.opening_balance;
  const draft: LedgerDraft = {
    ...ledgerDraftFrom(emptyLedgerForm(), value.openingBalanceSide),
    name: value.name,
    address: value.address,
    gst: value.gst,
    pan: value.pan,
    party_type: value.party_type && PARTY_TYPES.has(value.party_type) ? value.party_type : null,
    tcs_declaration_received: value.tcs_declaration_received,
    opening_balance: openingBalance,
    phone_number: value.phone_number,
    email: value.email,
    website: value.website,
    bank_name: value.bank_name,
    branch_name: value.branch_name,
    account_name: value.account_name,
    account_number: value.account_number,
    ifsc_code: value.ifsc_code,
  };
  if (!hasRealLedgerInput(draft)) return null;
  const { openingBalanceSide, ...form } = draft;
  return {
    form,
    // A kept amount carries its own side; the stored side only matters
    // while the amount box is still blank.
    openingBalanceSide: openingBalance !== null
      ? openingBalanceSideFromValue(openingBalance)
      : openingBalanceSide,
  };
}
