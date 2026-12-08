import { useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import axios from 'axios';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import api, { getApiErrorMessage } from '../../api/client';
import StatusToasts from '../../components/StatusToasts';
import { fetchCompanyProfile } from '../../features/invoices/api';
import { invoiceQueryKeys } from '../../features/invoices/queryKeys';
import {
  addSalesPerson,
  fetchSalesPersons,
  salesPersonQueryKeys,
  updateSalesPerson,
} from '../../features/salesPersons/api';
import {
  SALES_PERSON_CONTACT_HINT,
  contactValue,
  duplicateNameError,
  salesPersonContactErrors,
  salesPersonContacts,
  salesPersonPatch,
  serverContactErrors,
  splitSalesPersons,
  type SalesPersonContactErrors,
  type SalesPersonDraft,
} from '../../features/salesPersons/salesPersons';
import type { CompanyProfile, SalesPerson } from '../../types/api';
import { forgetSalesPersonId } from '../../utils/invoiceComposerPrefs';
import { activeCompanyId } from '../../utils/getStarted';
import { SAVE_FAILED_MESSAGE, isConnectionOrServerError } from '../../utils/saveFeedback';

/** What went wrong, in words: the server's reason (a duplicate name), never a raw network error. */
function saveError(err: unknown): string {
  return isConnectionOrServerError(err) ? SAVE_FAILED_MESSAGE : getApiErrorMessage(err, SAVE_FAILED_MESSAGE);
}

/** The server refused the name as taken (409): shown under the name, not under the form. */
function isDuplicateName(err: unknown): boolean {
  return axios.isAxiosError(err) && err.response?.status === 409;
}

/** A 422 about the phone or email, in the page's own words; null for anything else. */
function contactErrorsFrom(err: unknown): SalesPersonContactErrors | null {
  return axios.isAxiosError(err) && err.response?.status === 422 ? serverContactErrors(err.response.data?.detail) : null;
}

const NO_CONTACT_ERRORS: SalesPersonContactErrors = { phone: '', email: '' };
const EMPTY_DRAFT: SalesPersonDraft = { name: '', phone: '', email: '' };

type ContactField = 'phone' | 'email';

/** Moves the cursor to the first refused field, so Add or Save shows where to look. */
function focusFirstError(errors: SalesPersonContactErrors, refs: Record<ContactField, RefObject<HTMLInputElement>>) {
  if (errors.phone) refs.phone.current?.focus();
  else if (errors.email) refs.email.current?.focus();
}

/**
 * Phone and Email (#1551), side by side from 721px and stacked below, with one
 * shared hint. Both optional; each is checked when it loses focus and on save.
 */
function ContactFields({
  idPrefix,
  draft,
  errors,
  refs,
  onChange,
  onBlur,
  onKeyDown,
}: {
  idPrefix: string;
  draft: SalesPersonDraft;
  errors: SalesPersonContactErrors;
  refs: Record<ContactField, RefObject<HTMLInputElement>>;
  onChange: (field: ContactField, value: string) => void;
  onBlur: (field: ContactField) => void;
  onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
}) {
  const hintId = `${idPrefix}-contact-hint`;
  const describedBy = (field: ContactField) => `${errors[field] ? `${idPrefix}-${field}-error ` : ''}${hintId}`;
  return (
    <div className="field sales-person-contact">
      <div className="field-grid">
        <div className="field">
          <label htmlFor={`${idPrefix}-phone`}>
            Phone <span className="field-label__optional">(optional)</span>
          </label>
          <input
            ref={refs.phone}
            id={`${idPrefix}-phone`}
            className="input"
            type="tel"
            inputMode="tel"
            placeholder="98765 43210"
            autoComplete="off"
            maxLength={20}
            value={draft.phone}
            aria-invalid={errors.phone ? true : undefined}
            aria-describedby={describedBy('phone')}
            onChange={(event) => onChange('phone', event.target.value)}
            onBlur={() => onBlur('phone')}
            onKeyDown={onKeyDown}
          />
          {errors.phone ? (
            <p className="field-error" id={`${idPrefix}-phone-error`} role="alert">{errors.phone}</p>
          ) : null}
        </div>
        <div className="field">
          <label htmlFor={`${idPrefix}-email`}>
            Email <span className="field-label__optional">(optional)</span>
          </label>
          <input
            ref={refs.email}
            id={`${idPrefix}-email`}
            className="input"
            type="email"
            inputMode="email"
            placeholder="ravi@example.com"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={254}
            value={draft.email}
            aria-invalid={errors.email ? true : undefined}
            aria-describedby={describedBy('email')}
            onChange={(event) => onChange('email', event.target.value)}
            onBlur={() => onBlur('email')}
            onKeyDown={onKeyDown}
          />
          {errors.email ? (
            <p className="field-error" id={`${idPrefix}-email-error`} role="alert">{errors.email}</p>
          ) : null}
        </div>
      </div>
      <small className="field-hint" id={hintId}>{SALES_PERSON_CONTACT_HINT}</small>
    </div>
  );
}

/**
 * Settings › Sales persons (#1483): the on/off tick, then the list of names.
 * Admin and manager only (App.tsx guards the route, the API checks too).
 */
export default function SalesPersonsPage() {
  const queryClient = useQueryClient();
  const companyQuery = useQuery({ queryKey: invoiceQueryKeys.company, queryFn: fetchCompanyProfile });
  const company = companyQuery.data ?? null;
  /** The tick while its save is on the way, so it moves at once. */
  const [pendingOn, setPendingOn] = useState<boolean | null>(null);
  const [toggleState, setToggleState] = useState<'idle' | 'saved' | 'failed'>('idle');
  const enabled = pendingOn ?? Boolean(company?.enable_sales_persons);

  async function toggle(next: boolean) {
    if (!company || pendingOn !== null) return;
    setPendingOn(next);
    setToggleState('idle');
    try {
      // Only the name (required) and this setting: every field left out keeps what is saved.
      const res = await api.put<CompanyProfile>('/company/', { name: company.name, enable_sales_persons: next });
      queryClient.setQueryData(invoiceQueryKeys.company, res.data);
      // The composer, the Invoice Feed and the sidebar read the setting from these.
      void queryClient.invalidateQueries({ queryKey: ['company-setup-required'] });
      void queryClient.invalidateQueries({ queryKey: invoiceQueryKeys.all });
      // Off and on again starts the next bill at None.
      if (!next) forgetSalesPersonId(activeCompanyId());
      setToggleState('saved');
    } catch {
      setToggleState('failed');
    } finally {
      setPendingOn(null);
    }
  }

  return (
    <div className="page-grid">
      <section className="page-hero">
        <div>
          <p className="eyebrow">Settings</p>
          <h1 className="page-title">Sales persons</h1>
          <p className="section-copy">Pick who made each sale, then see each person’s sales and what is still due.</p>
        </div>
      </section>

      {companyQuery.isLoading ? (
        <div className="empty-state">Loading…</div>
      ) : (
        <>
          <section className="panel stack" aria-labelledby="sales-person-toggle-title">
            <div className="panel__header">
              <div>
                <p className="eyebrow">On / off</p>
                <h2 className="nav-panel__title" id="sales-person-toggle-title">Sales person on bills</h2>
              </div>
            </div>
            <div className="field field--full">
              <div className="sales-person-toggle">
                <input
                  id="sales-person-enabled"
                  type="checkbox"
                  checked={enabled}
                  disabled={!company}
                  aria-describedby={`sales-person-enabled-hint${toggleState === 'failed' ? ' sales-person-enabled-error' : ''}`}
                  onChange={(event) => void toggle(event.target.checked)}
                />
                <label htmlFor="sales-person-enabled">Pick a sales person on sales bills</label>
                <span className="field-hint sales-person-toggle__status" role="status">
                  {toggleState === 'saved' ? 'Saved' : ''}
                </span>
              </div>
              <small className="field-hint sales-person-toggle__hint" id="sales-person-enabled-hint">
                Adds an optional “Sales person” box to sales bills and a “Sales by person” report. Off: both are hidden. Names already on bills are kept.
              </small>
              {toggleState === 'failed' ? (
                <p className="field-error sales-person-toggle__hint" id="sales-person-enabled-error" role="alert">
                  {SAVE_FAILED_MESSAGE}
                </p>
              ) : null}
            </div>
          </section>

          {company?.enable_sales_persons ? <SalesPersonList /> : null}
        </>
      )}
    </div>
  );
}

function SalesPersonList() {
  const queryClient = useQueryClient();
  const listQuery = useQuery({
    queryKey: salesPersonQueryKeys.list(true),
    queryFn: () => fetchSalesPersons(true),
  });
  const persons = listQuery.data ?? [];
  const { active, removed } = splitSalesPersons(persons);

  const [newPerson, setNewPerson] = useState<SalesPersonDraft>(EMPTY_DRAFT);
  /** The name is taken. */
  const [addNameError, setAddNameError] = useState('');
  const [addContactErrors, setAddContactErrors] = useState<SalesPersonContactErrors>(NO_CONTACT_ERRORS);
  /** The save itself failed: shown under the form. */
  const [addFormError, setAddFormError] = useState('');
  const [adding, setAdding] = useState(false);
  const addingRef = useRef(false);
  const addRefs = { phone: useRef<HTMLInputElement>(null), email: useRef<HTMLInputElement>(null) };

  const [editingId, setEditingId] = useState<number | null>(null);
  const [editDraft, setEditDraft] = useState<SalesPersonDraft>(EMPTY_DRAFT);
  const [editNameError, setEditNameError] = useState('');
  const [editContactErrors, setEditContactErrors] = useState<SalesPersonContactErrors>(NO_CONTACT_ERRORS);
  const [editFormError, setEditFormError] = useState('');
  const editRefs = { phone: useRef<HTMLInputElement>(null), email: useRef<HTMLInputElement>(null) };
  const [busyId, setBusyId] = useState<number | null>(null);

  const [toastError, setToastError] = useState('');
  const [toastSuccess, setToastSuccess] = useState('');

  /** The list, and every other screen's copy of it (the composer's active names). */
  async function refresh(next?: SalesPerson[]) {
    if (next) queryClient.setQueryData(salesPersonQueryKeys.list(true), next);
    await queryClient.invalidateQueries({ queryKey: salesPersonQueryKeys.all });
  }

  /** The list with one row swapped for the saved one, kept A–Z like the server sorts it. */
  function withSaved(saved: SalesPerson): SalesPerson[] {
    const others = persons.filter((person) => person.id !== saved.id);
    return [...others, saved].sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()) || a.id - b.id);
  }

  function changeNew(field: keyof SalesPersonDraft, value: string) {
    setNewPerson((draft) => ({ ...draft, [field]: value }));
    if (field === 'name' && addNameError) setAddNameError('');
    if (field !== 'name' && addContactErrors[field]) setAddContactErrors((errors) => ({ ...errors, [field]: '' }));
    if (addFormError) setAddFormError('');
  }

  /** On leaving a filled-in field: an empty one is never an error. */
  function checkNew(field: ContactField) {
    const error = salesPersonContactErrors(newPerson.phone, newPerson.email)[field];
    setAddContactErrors((errors) => ({ ...errors, [field]: error }));
  }

  async function add() {
    const name = newPerson.name.trim();
    if (!name || addingRef.current) return;
    const contactErrors = salesPersonContactErrors(newPerson.phone, newPerson.email);
    const duplicate = duplicateNameError(name, persons);
    setAddNameError(duplicate);
    setAddContactErrors(contactErrors);
    if (contactErrors.phone || contactErrors.email) {
      focusFirstError(contactErrors, addRefs);
      return;
    }
    if (duplicate) return;
    addingRef.current = true;
    setAdding(true);
    setAddFormError('');
    try {
      const saved = await addSalesPerson({ name, phone: contactValue(newPerson.phone), email: contactValue(newPerson.email) });
      setNewPerson(EMPTY_DRAFT);
      await refresh(withSaved(saved));
    } catch (err) {
      const serverErrors = contactErrorsFrom(err);
      if (serverErrors) {
        setAddContactErrors(serverErrors);
        focusFirstError(serverErrors, addRefs);
      } else if (isDuplicateName(err)) {
        setAddNameError(saveError(err));
      } else {
        setAddFormError(saveError(err));
      }
    } finally {
      addingRef.current = false;
      setAdding(false);
    }
  }

  function addOnEnter(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter') {
      event.preventDefault();
      void add();
    }
  }

  function startEdit(person: SalesPerson) {
    setEditingId(person.id);
    setEditDraft({ name: person.name, phone: person.phone ?? '', email: person.email ?? '' });
    setEditNameError('');
    setEditContactErrors(NO_CONTACT_ERRORS);
    setEditFormError('');
  }

  function cancelEdit() {
    setEditingId(null);
    setEditDraft(EMPTY_DRAFT);
    setEditNameError('');
    setEditContactErrors(NO_CONTACT_ERRORS);
    setEditFormError('');
  }

  function changeEdit(field: keyof SalesPersonDraft, value: string) {
    setEditDraft((draft) => ({ ...draft, [field]: value }));
    if (field === 'name' && editNameError) setEditNameError('');
    if (field !== 'name' && editContactErrors[field]) setEditContactErrors((errors) => ({ ...errors, [field]: '' }));
    if (editFormError) setEditFormError('');
  }

  function checkEdit(field: ContactField) {
    const error = salesPersonContactErrors(editDraft.phone, editDraft.email)[field];
    setEditContactErrors((errors) => ({ ...errors, [field]: error }));
  }

  async function saveEdit(person: SalesPerson) {
    if (!editDraft.name.trim() || busyId !== null) return;
    const contactErrors = salesPersonContactErrors(editDraft.phone, editDraft.email);
    if (contactErrors.phone || contactErrors.email) {
      setEditContactErrors(contactErrors);
      focusFirstError(contactErrors, editRefs);
      return;
    }
    // Name, phone and email are all compared: nothing changed just closes the row.
    const patch = salesPersonPatch(person, editDraft);
    if (Object.keys(patch).length === 0) {
      cancelEdit();
      return;
    }
    if (patch.name !== undefined) {
      const duplicate = duplicateNameError(patch.name, persons, person.id);
      if (duplicate) {
        setEditNameError(duplicate);
        return;
      }
    }
    setBusyId(person.id);
    setEditNameError('');
    setEditFormError('');
    try {
      const saved = await updateSalesPerson(person.id, patch);
      cancelEdit();
      await refresh(withSaved(saved));
      // Every bill shows the new name. Phone and email are not on bills.
      if (patch.name !== undefined) void queryClient.invalidateQueries({ queryKey: invoiceQueryKeys.all });
    } catch (err) {
      const serverErrors = contactErrorsFrom(err);
      if (serverErrors) {
        setEditContactErrors(serverErrors);
        focusFirstError(serverErrors, editRefs);
      } else if (isDuplicateName(err)) {
        setEditNameError(saveError(err));
      } else {
        setEditFormError(saveError(err));
      }
    } finally {
      setBusyId(null);
    }
  }

  function editKeys(person: SalesPerson) {
    return (event: KeyboardEvent<HTMLInputElement>) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        void saveEdit(person);
      } else if (event.key === 'Escape') {
        cancelEdit();
      }
    };
  }

  async function setActive(person: SalesPerson, isActive: boolean) {
    if (busyId !== null) return;
    setBusyId(person.id);
    setToastError('');
    try {
      const saved = await updateSalesPerson(person.id, { is_active: isActive });
      if (!isActive) {
        // The next new bill starts at None rather than at a removed name.
        forgetSalesPersonId(activeCompanyId(), person.id);
        setToastSuccess(`${saved.name} removed. Old bills keep the name.`);
        if (editingId === person.id) cancelEdit();
      }
      await refresh(withSaved(saved));
    } catch (err) {
      setToastError(saveError(err));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="panel stack" aria-labelledby="sales-person-list-title">
      <StatusToasts
        error={toastError}
        success={toastSuccess}
        onClearError={() => setToastError('')}
        onClearSuccess={() => setToastSuccess('')}
      />
      <div className="panel__header">
        <div>
          <p className="eyebrow">Your team</p>
          <h2 className="nav-panel__title" id="sales-person-list-title">Sales persons</h2>
        </div>
      </div>

      <div className="field">
        <label htmlFor="sales-person-new">Add a sales person</label>
        <input
          id="sales-person-new"
          className="input"
          placeholder="Name, e.g. Ravi Kumar"
          maxLength={100}
          value={newPerson.name}
          aria-invalid={addNameError ? true : undefined}
          aria-describedby={`sales-person-new-hint${addNameError ? ' sales-person-new-error' : ''}`}
          onChange={(event) => changeNew('name', event.target.value)}
          onKeyDown={addOnEnter}
        />
        {addNameError ? <p className="field-error" id="sales-person-new-error" role="alert">{addNameError}</p> : null}
        <small className="field-hint" id="sales-person-new-hint">Only the name is needed. They don’t need a login.</small>
      </div>

      <ContactFields
        idPrefix="sales-person-new"
        draft={newPerson}
        errors={addContactErrors}
        refs={addRefs}
        onChange={changeNew}
        onBlur={checkNew}
        onKeyDown={addOnEnter}
      />

      <div className="button-row sales-person-add__actions">
        <button
          type="button"
          className="button button--primary"
          disabled={!newPerson.name.trim() || adding}
          aria-busy={adding || undefined}
          onClick={() => void add()}
        >
          Add sales person
        </button>
      </div>
      {addFormError ? <p className="field-error" role="alert">{addFormError}</p> : null}

      {listQuery.isLoading ? (
        <p className="muted-text">Loading…</p>
      ) : listQuery.isError ? (
        <div className="field">
          <p className="field-error" role="alert">Couldn’t load your sales persons. Check your internet and try again.</p>
          <button type="button" className="button button--ghost button--small sales-person-row__button" onClick={() => void listQuery.refetch()}>
            Retry
          </button>
        </div>
      ) : (
        <>
          {active.length === 0 ? (
            <p className="muted-text">No sales persons yet. Add the people who sell for you.</p>
          ) : (
            <div className="stack sales-person-list">
              {active.map((person) => {
                if (editingId === person.id) {
                  const onKeyDown = editKeys(person);
                  return (
                    <div key={person.id} className="stack sales-person-row sales-person-row--editing">
                      <div className="field">
                        <label htmlFor={`sales-person-edit-${person.id}`}>Name</label>
                        <input
                          id={`sales-person-edit-${person.id}`}
                          className="input"
                          maxLength={100}
                          value={editDraft.name}
                          autoFocus
                          aria-invalid={editNameError ? true : undefined}
                          aria-describedby={`sales-person-edit-hint-${person.id}${editNameError ? ` sales-person-edit-error-${person.id}` : ''}`}
                          onChange={(event) => changeEdit('name', event.target.value)}
                          onKeyDown={onKeyDown}
                        />
                        {editNameError ? (
                          <p className="field-error" id={`sales-person-edit-error-${person.id}`} role="alert">{editNameError}</p>
                        ) : null}
                        <small className="field-hint" id={`sales-person-edit-hint-${person.id}`}>
                          Changes the name on all of {person.name}’s bills too. For a new person, add them instead.
                        </small>
                      </div>
                      <ContactFields
                        idPrefix={`sales-person-edit-${person.id}`}
                        draft={editDraft}
                        errors={editContactErrors}
                        refs={editRefs}
                        onChange={changeEdit}
                        onBlur={checkEdit}
                        onKeyDown={onKeyDown}
                      />
                      <div className="sales-person-row__actions">
                        <button
                          type="button"
                          className="button button--primary button--small sales-person-row__button"
                          disabled={!editDraft.name.trim() || busyId === person.id}
                          aria-busy={busyId === person.id || undefined}
                          onClick={() => void saveEdit(person)}
                        >
                          Save
                        </button>
                        <button type="button" className="button button--ghost button--small sales-person-row__button" onClick={cancelEdit}>
                          Cancel
                        </button>
                      </div>
                      {editFormError ? <p className="field-error" role="alert">{editFormError}</p> : null}
                    </div>
                  );
                }
                const contacts = salesPersonContacts(person);
                return (
                  <div key={person.id} className={`sales-person-row${contacts.length > 0 ? ' sales-person-row--contact' : ''}`}>
                    <div className="sales-person-row__name"><strong>{person.name}</strong></div>
                    <button
                      type="button"
                      className="button button--ghost button--small sales-person-row__button"
                      aria-label={`Edit ${person.name}`}
                      onClick={() => startEdit(person)}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      className="button button--ghost button--small sales-person-row__button"
                      aria-label={`Remove ${person.name}`}
                      disabled={busyId === person.id}
                      onClick={() => void setActive(person, false)}
                    >
                      Remove
                    </button>
                    {contacts.length > 0 ? (
                      <div className="table-subtext sales-person-row__contact">
                        {contacts.map((contact) => <span key={contact}>{contact}</span>)}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}

          {removed.length > 0 ? (
            <>
              <p className="eyebrow sales-person-removed-title">Removed · not offered on new bills</p>
              <div className="stack sales-person-list">
                {removed.map((person) => (
                  <div key={person.id} className="sales-person-row sales-person-row--removed">
                    <div className="sales-person-row__name">
                      <span className="sales-person-row__removed-name">{person.name}</span>
                      <div className="table-subtext">Old bills keep this name</div>
                    </div>
                    <button
                      type="button"
                      className="button button--ghost button--small sales-person-row__button"
                      aria-label={`Bring back ${person.name}`}
                      disabled={busyId === person.id}
                      onClick={() => void setActive(person, true)}
                    >
                      Bring back
                    </button>
                  </div>
                ))}
              </div>
            </>
          ) : null}
        </>
      )}
    </section>
  );
}
