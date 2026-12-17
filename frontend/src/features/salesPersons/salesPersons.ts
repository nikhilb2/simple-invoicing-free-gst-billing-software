import type { Invoice, Ledger, SalesPerson } from '../../types/api';

/**
 * Sales persons on sales bills (#1483): the words and choices of the Settings
 * page, the composer box and the Invoice Feed column, kept here so they can be
 * tested without rendering.
 */

/** Admin and manager add, rename, remove and bring back (the same roles as the API). */
export function canManageSalesPersons(role: string | null | undefined): boolean {
  return role === 'admin' || role === 'manager';
}

/** The list as the Settings page shows it: active names, then the removed ones. Both stay A–Z. */
export function splitSalesPersons(persons: SalesPerson[]): { active: SalesPerson[]; removed: SalesPerson[] } {
  return {
    active: persons.filter((person) => person.is_active),
    removed: persons.filter((person) => !person.is_active),
  };
}

/**
 * `Ravi is already in your list.` when the typed name is one in the list, in any
 * case, removed ones too (the server refuses those as well). `keepId` is the
 * person being renamed, who may keep their own name.
 */
export function duplicateNameError(typed: string, persons: SalesPerson[], keepId?: number): string {
  const name = typed.trim().toLowerCase();
  if (!name) return '';
  const existing = persons.find((person) => person.id !== keepId && person.name.trim().toLowerCase() === name);
  return existing ? `${existing.name} is already in your list.` : '';
}

export type SalesPersonOption = { value: string; label: string };

/** The bill's own person while it is edited, so a removed one stays picked. */
export type KeptSalesPerson = { id: number; name: string } | null;

/**
 * The composer's options: `None` first, then the active persons A–Z. A bill being
 * edited keeps its own person even after they were removed, as `Imran (removed)`;
 * a removed person is never offered on any other bill. `active` is undefined
 * while the list loads: the edited bill's person shows by name until it is known.
 */
export function composerSalesPersonOptions(active: SalesPerson[] | undefined, kept: KeptSalesPerson): SalesPersonOption[] {
  const options: SalesPersonOption[] = [
    { value: '', label: 'None' },
    ...(active ?? []).filter((person) => person.is_active).map((person) => ({ value: String(person.id), label: person.name })),
  ];
  if (kept && !options.some((option) => option.value === String(kept.id))) {
    options.push({ value: String(kept.id), label: active ? `${kept.name} (removed)` : kept.name });
  }
  return options;
}

/** The line under the box while it still shows the person of the customer's last bill (#1815). */
export const LAST_BILL_SALES_PERSON_HINT = 'Same as your last bill for this customer.';

export type ComposerSalesPerson = {
  options: SalesPersonOption[];
  /** The option shown and saved: a person's id, or '' for None. */
  value: string;
  /** Filled in from the customer, so the line under the box says so. */
  fromLastBill: boolean;
  /** False while a None in the box only means that the list or the customer is not loaded. */
  known: boolean;
};

/**
 * What the box shows and the bill saves. `picked` is the person ('' for None) chosen by
 * hand on this bill, or the own person of a bill being edited or copied; it stays when the
 * customer changes. Null until then, and the box follows the customer: the person of their
 * last bill (#1815). Read from the customer on every render, so nothing can arrive late
 * and replace a choice. A person who is not among the options (removed since, or no
 * longer active on a copied bill) is None, never a name the box does not list.
 */
export function composerSalesPerson({ picked, customer, active, kept, editing }: {
  picked: string | null;
  /** The picked customer. Undefined with none, or while they are not in the loaded list. */
  customer: Pick<Ledger, 'last_sales_person_id'> | undefined;
  /** The active persons. Undefined while they load, or when they can't be read. */
  active: SalesPerson[] | undefined;
  kept: KeptSalesPerson;
  editing: boolean;
}): ComposerSalesPerson {
  const options = composerSalesPersonOptions(active, kept);
  const wanted = picked ?? String(customer?.last_sales_person_id ?? '');
  const value = options.some((option) => option.value === wanted) ? wanted : '';
  return {
    options,
    value,
    fromLastBill: picked === null && value !== '',
    known: editing || (active !== undefined && (picked !== null || customer !== undefined)),
  };
}

/**
 * The field on the saved bill. Only a sales bill, and only while the setting is
 * on, sends it: with the setting off an old bill keeps its name because the
 * field is left out, and `null` would clear it. On a new bill `null` also clears
 * the customer's person (#1815), so a None nobody could have chosen is left out.
 */
export function salesPersonPayload(
  enabled: boolean,
  voucherType: string,
  box: Pick<ComposerSalesPerson, 'value' | 'known'>,
): { sales_person_id?: number | null } {
  if (!enabled || voucherType !== 'sales' || !box.known) return {};
  return { sales_person_id: box.value ? Number(box.value) : null };
}

/** The list with the customer's person as the saved bill left it, so their next bill starts right before any reload (#1815). */
export function withSavedSalesPerson(ledgers: Ledger[], saved: Ledger | null | undefined): Ledger[] {
  if (!saved) return ledgers;
  return ledgers.map((ledger) => (
    ledger.id === saved.id ? { ...ledger, last_sales_person_id: saved.last_sales_person_id } : ledger
  ));
}

/** `Imran (removed)` for a removed person, else the name. Empty when the bill has none. */
export function salesPersonLabel(
  invoice: Pick<Invoice, 'sales_person_id' | 'sales_person_name'>,
  removedIds: ReadonlySet<number>,
): string {
  const name = invoice.sales_person_name?.trim();
  if (!name) return '';
  return invoice.sales_person_id != null && removedIds.has(invoice.sales_person_id) ? `${name} (removed)` : name;
}

/** The Invoice Feed column: only while the setting is on and a listed bill has a person. */
export function showSalesPersonColumn(enabled: boolean, invoices: Pick<Invoice, 'sales_person_name'>[]): boolean {
  return enabled && invoices.some((invoice) => Boolean(invoice.sales_person_name?.trim()));
}

/** The removed persons' ids, for the `(removed)` label. */
export function removedSalesPersonIds(persons: SalesPerson[] | undefined): Set<number> {
  return new Set((persons ?? []).filter((person) => !person.is_active).map((person) => person.id));
}

/** The composer's line under the box when the list is empty. Staff cannot open Settings, so they are told who can. */
export function noSalesPersonsHint(role: string | null | undefined): string {
  return canManageSalesPersons(role) ? 'No sales persons yet.' : 'No sales persons yet. Ask the owner to add them.';
}

// ── Phone and email (#1551) ──────────────────────────────────────────────────

/** The one hint under Phone and Email, also used by the share screen. */
export const SALES_PERSON_CONTACT_HINT = 'For sharing their sales report on WhatsApp or email.';
export const SALES_PERSON_PHONE_ERROR = 'Enter a phone number like 98765 43210.';
export const SALES_PERSON_EMAIL_ERROR = 'Enter an email like ravi@example.com.';

/**
 * `Enter a phone number like 98765 43210.` for a phone with anything but digits,
 * spaces, `+`, `-` and brackets, or fewer than 10 digits. Empty is fine: the
 * phone is optional. The server checks the same.
 */
export function salesPersonPhoneError(typed: string): string {
  const phone = typed.trim();
  if (!phone) return '';
  const digits = phone.replace(/\D/g, '').length;
  return /^[0-9 +()-]+$/.test(phone) && digits >= 10 && phone.length <= 20 ? '' : SALES_PERSON_PHONE_ERROR;
}

/**
 * `Enter an email like ravi@example.com.` unless the trimmed text is one `@` with
 * something before it and a dotted name after it (`ravi@gmail` is refused).
 * Empty is fine: the email is optional.
 */
export function salesPersonEmailError(typed: string): string {
  const email = typed.trim();
  if (!email) return '';
  return /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(email) ? '' : SALES_PERSON_EMAIL_ERROR;
}

/** What is saved: trimmed, and an empty field is null ("none"). */
export function contactValue(typed: string): string | null {
  return typed.trim() || null;
}

export type SalesPersonContactErrors = { phone: string; email: string };

/** Both checks at once, for Add and Save. */
export function salesPersonContactErrors(phone: string, email: string): SalesPersonContactErrors {
  return { phone: salesPersonPhoneError(phone), email: salesPersonEmailError(email) };
}

/**
 * The field a 422 from the server is about, with the page's own words: the
 * server refuses the same phone and email the page does, so this only shows
 * when the two checks differ. Null when the error is about something else.
 */
export function serverContactErrors(detail: unknown): SalesPersonContactErrors | null {
  if (!Array.isArray(detail)) return null;
  const fields = new Set(
    detail.map((item) => (Array.isArray(item?.loc) ? item.loc[item.loc.length - 1] : null)),
  );
  if (!fields.has('phone') && !fields.has('email')) return null;
  return {
    phone: fields.has('phone') ? SALES_PERSON_PHONE_ERROR : '',
    email: fields.has('email') ? SALES_PERSON_EMAIL_ERROR : '',
  };
}

/** The small line under a name in the list: phone first, then email. Empty when neither. */
export function salesPersonContacts(person: Pick<SalesPerson, 'phone' | 'email'>): string[] {
  return [person.phone?.trim(), person.email?.trim()].filter((value): value is string => Boolean(value));
}

export type SalesPersonDraft = { name: string; phone: string; email: string };

/**
 * Only what the edit changed, compared after trimming. Empty when nothing did,
 * so Save just closes the row.
 */
export function salesPersonPatch(
  person: SalesPerson,
  draft: SalesPersonDraft,
): { name?: string; phone?: string | null; email?: string | null } {
  const patch: { name?: string; phone?: string | null; email?: string | null } = {};
  const name = draft.name.trim();
  if (name !== person.name) patch.name = name;
  const phone = contactValue(draft.phone);
  if (phone !== (person.phone?.trim() || null)) patch.phone = phone;
  const email = contactValue(draft.email);
  if (email !== (person.email?.trim() || null)) patch.email = email;
  return patch;
}
