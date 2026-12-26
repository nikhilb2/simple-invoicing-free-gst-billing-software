/** Which e-way bill fields apply, and the payload the modal sends (#1220). */

export const ROAD_MODE = '1';
export const SUB_SUPPLY_EXPORT = '3';

type ShownFields = {
  transaction_type: string;
  sub_supply_type: string;
  transport_mode: string;
};

type PayloadFields = ShownFields & {
  seller_state_code: string;
  dispatch_state_code: string;
  buyer_state_code: string;
  ship_to_state_code: string;
  transport_doc_no: string;
  transport_doc_date: string;
};

// NIC only separates the actual from-state on a Dispatch From movement, and the
// actual to-state on a Ship To movement or an export.
export function showDispatchState(form: ShownFields): boolean {
  return form.transaction_type === '3' || form.transaction_type === '4';
}

export function showShipToState(form: ShownFields): boolean {
  return form.transaction_type === '2' || form.transaction_type === '4' || form.sub_supply_type === SUB_SUPPLY_EXPORT;
}

/** Rail, air and ship carry a transport document; by road the fields are hidden. */
export function showTransportDoc(form: ShownFields): boolean {
  return form.transport_mode !== ROAD_MODE;
}

/**
 * The form as sent to the server: a field the modal hides for this form isn't sent
 * with what was typed before it was hidden. A transport document typed under Rail and
 * left behind on a switch to Road would otherwise be checked on a field the user can't
 * see, and end up in the Road e-way bill's JSON.
 */
export function ewayBillPayload<T extends PayloadFields>(form: T): T {
  const transportDoc = showTransportDoc(form);
  return {
    ...form,
    dispatch_state_code: showDispatchState(form) ? form.dispatch_state_code : form.seller_state_code,
    ship_to_state_code: showShipToState(form) ? form.ship_to_state_code : form.buyer_state_code,
    transport_doc_no: transportDoc ? form.transport_doc_no : '',
    transport_doc_date: transportDoc ? form.transport_doc_date : '',
  };
}

// ── Text the file would leave empty (#1615) ──

// What the server keeps in names and addresses (backend DISALLOWED_TEXT_REGEX).
const DISALLOWED_TEXT = /[^A-Za-z0-9 @#\-/,&.]/g;
const NAME_LIMIT = 100;
const ADDRESS_LIMIT = 120;

export type EwayTextProblem = { field: string; message: string };

type TextFields = {
  seller_trade_name: string;
  seller_address_1: string;
  seller_address_2: string;
  buyer_trade_name: string;
  buyer_address_1: string;
  buyer_address_2: string;
};

/** The text as the server writes it to the file: one line, only the characters NIC allows. */
export function nicText(value: string | null | undefined, limit?: number): string {
  const oneLine = (value ?? '').split(/\s+/).filter(Boolean).join(' ');
  const text = oneLine.replace(DISALLOWED_TEXT, '').split(/\s+/).filter(Boolean).join(' ');
  return limit ? text.slice(0, limit).trim() : text;
}

/** True when the text has letters, and the file would keep none of the English ones. */
export function hasNoEnglishLetter(value: string | null | undefined, limit?: number): boolean {
  const original = (value ?? '').split(/\s+/).filter(Boolean).join(' ');
  if (!/\p{L}/u.test(original)) return false;
  return !/[A-Za-z]/.test(nicText(original, limit));
}

function shown(value: string): string {
  return value.split(/\s+/).filter(Boolean).join(' ');
}

function noEnglishMessage(kind: string, value: string, limit: number, fix: string, address: boolean): string {
  const kept = nicText(value, limit);
  const result = address && kept ? `so the file would keep only “${kept}”.` : 'so the file would leave it empty.';
  return `${kind} “${shown(value)}” has no English letters, ${result} ${fix}`;
}

/** Names and addresses in the form that the file would leave empty or cut down to a PIN code. Same text as the server. */
export function ewayTextProblems(form: TextFields): EwayTextProblem[] {
  const problems: EwayTextProblem[] = [];
  const parties = [
    { party: 'seller', nameKind: 'Your business name', addressKind: 'Your business address', section: 'Seller Details' },
    { party: 'buyer', nameKind: 'Buyer name', addressKind: 'Buyer address', section: 'Buyer Details' },
  ] as const;
  for (const { party, nameKind, addressKind, section } of parties) {
    const nameField = `${party}_trade_name` as const;
    const name = form[nameField];
    if (hasNoEnglishLetter(name, NAME_LIMIT)) {
      const saved = party === 'buyer' ? ' Your customer’s saved name stays as it is.' : '';
      problems.push({
        field: nameField,
        message: noEnglishMessage(nameKind, name, NAME_LIMIT, `Type the name in English letters in Trade Name under ${section}.${saved}`, false),
      });
    }
    for (const line of ['1', '2'] as const) {
      const field = `${party}_address_${line}` as const;
      const text = form[field];
      if (hasNoEnglishLetter(text, ADDRESS_LIMIT)) {
        problems.push({
          field,
          message: noEnglishMessage(addressKind, text, ADDRESS_LIMIT, `Type it in English letters in Address Line ${line} under ${section}.`, true),
        });
      }
    }
  }
  return problems;
}

/** An item problem the owner fixes in Catalogue, not in this form. */
export function isCatalogueProblem(field: string): boolean {
  return /^item_\d+_(name|description)$/.test(field);
}

/** The Catalogue search for one item by name: the page reads it from `q` (#1601). */
export function catalogueSearchPath(productName: string): string {
  return `/catalogue?q=${encodeURIComponent(productName)}`;
}

/**
 * The part of a message before its trailing word "Catalogue", or null when
 * the message does not end with that word. The modal renders the word itself
 * as the link ("…Add it in Catalogue", #1601), so the visible text is
 * unchanged and only its end becomes clickable.
 */
export function beforeCatalogueWord(message: string): string | null {
  const word = 'Catalogue';
  return message.endsWith(word) ? message.slice(0, -word.length) : null;
}

/** An item name or description the file would leave empty, wherever the owner fixes it (Catalogue or the bill line). */
export function isItemTextProblem(field: string): boolean {
  return /^item_\d+_(name|description|line_description)$/.test(field);
}

/**
 * A bill or challan with only services (SAC codes): it never needs an E-Way Bill, so there is nothing to fix.
 * The message is checked as well as the field, because the "too many items" error uses the same field.
 */
export function isServicesOnly(errors: { field: string; message: string }[]): boolean {
  return errors.some(
    (e) => (e.field === 'invoice_items' || e.field === 'challan_items') && e.message.includes('only has services'),
  );
}
