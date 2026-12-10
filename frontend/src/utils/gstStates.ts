/** GST state codes, as they appear at the start of a GSTIN. */
export const GST_STATES: { code: string; name: string }[] = [
  { code: '37', name: 'Andhra Pradesh' },
  { code: '28', name: 'Andhra Pradesh (before division)' },
  { code: '12', name: 'Arunachal Pradesh' },
  { code: '18', name: 'Assam' },
  { code: '10', name: 'Bihar' },
  { code: '04', name: 'Chandigarh' },
  { code: '22', name: 'Chhattisgarh' },
  { code: '26', name: 'Dadra and Nagar Haveli and Daman and Diu' },
  { code: '25', name: 'Daman and Diu' },
  { code: '07', name: 'Delhi' },
  { code: '30', name: 'Goa' },
  { code: '24', name: 'Gujarat' },
  { code: '06', name: 'Haryana' },
  { code: '02', name: 'Himachal Pradesh' },
  { code: '01', name: 'Jammu and Kashmir' },
  { code: '20', name: 'Jharkhand' },
  { code: '29', name: 'Karnataka' },
  { code: '32', name: 'Kerala' },
  { code: '38', name: 'Ladakh' },
  { code: '31', name: 'Lakshadweep' },
  { code: '23', name: 'Madhya Pradesh' },
  { code: '27', name: 'Maharashtra' },
  { code: '14', name: 'Manipur' },
  { code: '17', name: 'Meghalaya' },
  { code: '15', name: 'Mizoram' },
  { code: '13', name: 'Nagaland' },
  { code: '21', name: 'Odisha' },
  { code: '34', name: 'Puducherry' },
  { code: '03', name: 'Punjab' },
  { code: '08', name: 'Rajasthan' },
  { code: '11', name: 'Sikkim' },
  { code: '33', name: 'Tamil Nadu' },
  { code: '36', name: 'Telangana' },
  { code: '16', name: 'Tripura' },
  { code: '09', name: 'Uttar Pradesh' },
  { code: '05', name: 'Uttarakhand' },
  { code: '19', name: 'West Bengal' },
  { code: '35', name: 'Andaman and Nicobar Islands' },
  { code: '97', name: 'Other Territory' },
];

const STATE_CODES = new Set(GST_STATES.map((state) => state.code));

/**
 * Codes that only old data should carry. 28 is Andhra Pradesh before its 2014
 * division, now 37, and 25 is Daman and Diu, merged into 26 in 2020. Offered to
 * a seller in 37, 28 looks like home but is another state, so it charges IGST
 * on a local sale.
 */
const RETIRED_STATE_CODES = new Set(['25', '28']);

/** The states to offer, plus a retired one when that is what the document already says. */
export function placeOfSupplyOptions(current: string): { code: string; name: string }[] {
  return GST_STATES.filter((state) => !RETIRED_STATE_CODES.has(state.code) || state.code === current);
}

function stateCode(gstin?: string | null): string {
  const state = gstin?.trim().slice(0, 2) ?? '';
  return /^\d{2}$/.test(state) ? state : '';
}

/**
 * A place of supply the user picked. It belongs to the ledger it was picked for,
 * so choosing another ledger falls back to that ledger's own default.
 */
export type PlaceOfSupplyChoice = { ledgerId: string; code: string };

/**
 * The place of supply a sale will be filed under: the user's choice, else the
 * buyer's GSTIN state, else the seller's own state. Mirrors
 * default_place_of_supply on the backend. Empty when the seller has no GSTIN, or
 * when the buyer's GSTIN starts with a code that is not a state (99).
 */
export function resolvePlaceOfSupply(
  choice: PlaceOfSupplyChoice | null,
  ledgerId: string,
  companyGst?: string | null,
  ledgerGst?: string | null,
): string {
  if (!stateCode(companyGst)) return '';
  if (choice && choice.ledgerId === ledgerId) return choice.code;
  const buyerState = stateCode(ledgerGst);
  if (buyerState) return STATE_CODES.has(buyerState) ? buyerState : '';
  return stateCode(companyGst);
}

export function isInterstatePlaceOfSupply(placeOfSupply: string, companyGst?: string | null): boolean {
  const companyState = stateCode(companyGst);
  return Boolean(placeOfSupply && companyState) && placeOfSupply !== companyState;
}

/**
 * A warning when the place of supply an invoice was saved with no longer matches
 * the state on its buyer's GSTIN. It stays as saved, because a registered buyer can
 * take delivery elsewhere, and its tax was charged for that state.
 */
export function stalePlaceOfSupplyWarning(
  saved: string | null | undefined,
  current: string,
  ledgerGst?: string | null,
  /** What the document is called: "quotation" or "proforma invoice" for an offer (#1583). */
  documentWord = 'invoice',
): string | null {
  const buyerState = stateCode(ledgerGst);
  if (!saved || current !== saved || !STATE_CODES.has(buyerState) || buyerState === saved) return null;
  const name = (code: string) => GST_STATES.find((state) => state.code === code)?.name ?? code;
  return (
    `This ${documentWord} was saved with ${saved} – ${name(saved)} as its place of supply, but the buyer's GSTIN `
    + `is now in ${buyerState} – ${name(buyerState)}. It won't change on its own, so check it before saving.`
  );
}

/**
 * Documents that carry a place of supply: a sales bill, and a quotation or proforma
 * (#1583), which quote the tax the bill will charge. A purchase takes its state from
 * the supplier's GSTIN; receipts and payments have no tax.
 */
export function takesPlaceOfSupply(voucherType: string): boolean {
  return voucherType === 'sales' || voucherType === 'quotation' || voucherType === 'proforma';
}

/** The hint under the place of supply while it is still the one taken from the customer's last bill (#1463). */
export const LAST_BILL_PLACE_OF_SUPPLY_HINT = 'Same as your last bill for this customer. Change it if this one is going to another state.';

/**
 * Whether a new sale, quotation or proforma should look up the customer's last
 * sales bill for its place of supply (#1463, #1583). Only a customer with no GSTIN,
 * since a GSTIN already names the state; only a new document by a seller with a
 * GSTIN; and only while nothing
 * has set the place of supply for this customer yet (a hand pick, or a copy,
 * repeat or conversion that carries its own).
 */
export function looksUpLastPlaceOfSupply({
  voucherType,
  editing,
  companyGst,
  ledgerId,
  ledgerGst,
  choice,
}: {
  voucherType: string;
  /** A saved invoice or quotation is open for editing. */
  editing: boolean;
  companyGst?: string | null;
  ledgerId: string;
  /** Undefined while the customer is not in the loaded list, so their GSTIN is not known. */
  ledgerGst: string | null | undefined;
  choice: PlaceOfSupplyChoice | null;
}): boolean {
  if (!takesPlaceOfSupply(voucherType) || editing || !stateCode(companyGst) || !ledgerId) return false;
  if (ledgerGst === undefined || ledgerGst?.trim()) return false;
  return !(choice && choice.ledgerId === ledgerId);
}

export type LastSaleBill = {
  ledger_id: number | null;
  voucher_type: string;
  status?: string;
  place_of_supply?: string | null;
};

/**
 * The place of supply to start a new sale at: that of the customer's newest
 * sales bill (bills come newest first) that is not cancelled and has one. Empty
 * when there is none, or when it is the seller's own state, which is the
 * default anyway.
 */
export function lastBillPlaceOfSupply(bills: LastSaleBill[], ledgerId: string, companyGst?: string | null): string {
  const last = bills.find((bill) => (
    String(bill.ledger_id) === ledgerId
    && bill.voucher_type === 'sales'
    && bill.status !== 'cancelled'
    && Boolean(bill.place_of_supply)
  ));
  const code = last?.place_of_supply ?? '';
  if (!STATE_CODES.has(code) || code === stateCode(companyGst)) return '';
  return code;
}

/**
 * Lookups of customers' last place of supply. Only the newest one may answer:
 * picking another customer or a state by hand cancels any still running, so a
 * slow answer never overwrites what the user chose or lands on another
 * customer. A failed lookup changes nothing.
 */
export function lastPlaceOfSupplyLookups() {
  let current = 0;
  return {
    cancel() {
      current += 1;
    },
    async run({
      ledgerId,
      companyGst,
      fetchBills,
      currentChoice,
      apply,
    }: {
      ledgerId: string;
      companyGst?: string | null;
      fetchBills: (ledgerId: string) => Promise<LastSaleBill[]>;
      /** The place of supply chosen at the moment the answer comes. */
      currentChoice: () => PlaceOfSupplyChoice | null;
      apply: (choice: PlaceOfSupplyChoice) => void;
    }): Promise<void> {
      current += 1;
      const token = current;
      let code: string;
      try {
        code = lastBillPlaceOfSupply(await fetchBills(ledgerId), ledgerId, companyGst);
      } catch {
        return;
      }
      if (token !== current || !code) return;
      const choice = currentChoice();
      if (choice && choice.ledgerId === ledgerId) return;
      apply({ ledgerId, code });
    },
  };
}

/** The hint shows while the place of supply is still the one taken from the last bill. */
export function showsLastBillHint(
  prefill: PlaceOfSupplyChoice | null,
  choice: PlaceOfSupplyChoice | null,
  ledgerId: string,
): boolean {
  return Boolean(
    prefill && choice && ledgerId
    && prefill.ledgerId === ledgerId && choice.ledgerId === ledgerId && choice.code === prefill.code,
  );
}

/**
 * The notice in the "Creating a tax invoice from QT-…" box (#1463). A quotation or
 * proforma saved before #1583 keeps no place of supply, so for a customer with no
 * GSTIN its tax was CGST + SGST, the shop's own state. (One saved since carries its
 * own into the bill, so no lookup runs and this stays empty.) When the bill starts at the state of the
 * customer's last bill instead, its tax heads change, and this says so before
 * saving. Empty when the heads are the same as the quotation's, when the place of
 * supply is the shop's own state (or was set back to it), and for a customer with
 * a GSTIN or with no earlier bill in another state.
 */
export function conversionTaxSplitNotice({
  quotationInterstate,
  lastBill,
  ledgerId,
  ledgerGst,
  placeOfSupply,
  companyGst,
}: {
  /** Whether the quotation's tax was IGST. */
  quotationInterstate: boolean;
  /** Where the customer's last bill went, as the lookup found it. A hand pick leaves it. */
  lastBill: PlaceOfSupplyChoice | null;
  ledgerId: string;
  ledgerGst: string | null | undefined;
  /** The bill's place of supply as it now stands. */
  placeOfSupply: string;
  companyGst?: string | null;
}): string | null {
  if (!lastBill || !ledgerId || lastBill.ledgerId !== ledgerId || ledgerGst?.trim()) return null;
  const companyState = stateCode(companyGst);
  if (!companyState || !placeOfSupply || placeOfSupply === companyState) return null;
  const interstate = isInterstatePlaceOfSupply(placeOfSupply, companyGst);
  if (interstate === quotationInterstate) return null;
  const heads = (igst: boolean) => (igst ? 'IGST' : 'CGST + SGST');
  const lastState = GST_STATES.find((state) => state.code === lastBill.code)?.name ?? lastBill.code;
  return (
    `Tax will now be ${heads(interstate)} instead of ${heads(quotationInterstate)}, because your last bill `
    + `for this customer went to ${lastState}. The tax heads change; the total tax stays the same.`
  );
}

/**
 * Whether the server's "tax split changed" warning on a quotation conversion should
 * show. It compares the quotation with the customer's saved GSTIN, but the bill can
 * end up with the quotation's own tax heads (the last bill's place of supply, or a
 * hand pick, cancels the change), and then the warning would contradict the bill.
 */
export function showsServerTaxSplitWarning(
  code: string,
  billInterstate: boolean,
  quotationInterstate: boolean | null | undefined,
): boolean {
  if (code !== 'tax_split_changed') return true;
  return billInterstate !== (quotationInterstate ?? false);
}
