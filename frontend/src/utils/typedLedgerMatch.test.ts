import { describe, expect, it } from 'vitest';
import { customerProblem, ledgersContaining, matchTypedLedger } from './typedLedgerMatch';

/* #1252: a name typed into the Customer box and not picked. */
const ledgers = [
  { id: 1, name: 'Ramesh Stores', gst: '27AAAAA0000A1Z5' },
  { id: 2, name: 'Ramesh Traders', gst: '' },
  { id: 3, name: 'Gupta Kirana', gst: '29BBBBB1111B1Z6' },
  { id: 4, name: 'Mehta Sons', gst: '' },
  { id: 5, name: 'mehta sons', gst: '' },
];

describe('matchTypedLedger', () => {
  it('picks the one ledger whose name is the typed text, in any case and with spaces around', () => {
    expect(matchTypedLedger('Ramesh Stores', ledgers)).toEqual({ kind: 'exact', ledger: ledgers[0] });
    expect(matchTypedLedger('ramesh stores', ledgers)).toEqual({ kind: 'exact', ledger: ledgers[0] });
    expect(matchTypedLedger('  RAMESH STORES  ', ledgers)).toEqual({ kind: 'exact', ledger: ledgers[0] });
  });

  it('picks by the box label "Name (GSTIN)" but not by the GSTIN alone', () => {
    expect(matchTypedLedger('Gupta Kirana (29BBBBB1111B1Z6)', ledgers)).toEqual({ kind: 'exact', ledger: ledgers[2] });
    expect(matchTypedLedger('29BBBBB1111B1Z6', ledgers)).toEqual({ kind: 'several', count: 1 });
  });

  it('says none when nothing is saved under the name', () => {
    expect(matchTypedLedger('Sharma Ji', ledgers)).toEqual({ kind: 'none' });
    expect(matchTypedLedger('Sharma Ji', [])).toEqual({ kind: 'none' });
  });

  it('says several when the text is part of two or more ledgers and none exactly', () => {
    expect(matchTypedLedger('Ramesh', ledgers)).toEqual({ kind: 'several', count: 2 });
    expect(matchTypedLedger(' ramesh ', ledgers)).toEqual({ kind: 'several', count: 2 });
  });

  it('says several when two ledgers have exactly that name, whatever the case', () => {
    expect(matchTypedLedger('Mehta Sons', ledgers)).toEqual({ kind: 'several', count: 2 });
  });

  it('treats a part of only one ledger as that ledger to pick, not a new name: "Gupta"', () => {
    expect(matchTypedLedger('Gupta', ledgers)).toEqual({ kind: 'several', count: 1 });
  });

  it('counts a ledger once when it comes from both the server and the loaded list', () => {
    expect(matchTypedLedger('ramesh stores', [ledgers[0], ...ledgers])).toEqual({ kind: 'exact', ledger: ledgers[0] });
    expect(ledgersContaining('ramesh', [ledgers[0], ...ledgers])).toHaveLength(2);
  });

  it('has nothing to say about an empty box', () => {
    expect(matchTypedLedger('   ', ledgers)).toEqual({ kind: 'empty' });
  });
});

describe('ledgersContaining', () => {
  it('lists what the dropdown shows for the text: name or GSTIN contains it', () => {
    expect(ledgersContaining('ramesh', ledgers).map((ledger) => ledger.id)).toEqual([1, 2]);
    expect(ledgersContaining('29bbb', ledgers).map((ledger) => ledger.id)).toEqual([3]);
    expect(ledgersContaining('  ', ledgers)).toEqual([]);
  });
});

describe('customerProblem', () => {
  it('is nothing once a customer is picked', () => {
    expect(customerProblem('1', 'whatever', ledgers, undefined, false)).toBeNull();
  });

  it('keeps the old words for an empty box', () => {
    expect(customerProblem('', '', ledgers, undefined, false)).toEqual({ kind: 'customer' });
    expect(customerProblem('', '   ', ledgers, undefined, false)).toEqual({ kind: 'customer' });
  });

  it('says an unsaved name is not saved, with the text trimmed', () => {
    expect(customerProblem('', ' Sharma Ji ', ledgers, undefined, false)).toEqual({ kind: 'customer-unsaved', name: 'Sharma Ji' });
  });

  it('says how many customers a partial name matches', () => {
    expect(customerProblem('', 'Ramesh', ledgers, undefined, false)).toEqual({ kind: 'customer-ambiguous', name: 'Ramesh', count: 2 });
    expect(customerProblem('', 'Gupta', ledgers, undefined, false)).toEqual({ kind: 'customer-ambiguous', name: 'Gupta', count: 1 });
  });

  it('says nothing yet about an exact name that is about to be picked', () => {
    expect(customerProblem('', 'ramesh stores', ledgers, undefined, false)).toEqual({ kind: 'customer-pending' });
  });

  it('with only the first page loaded, waits for the server before saying a name is not saved', () => {
    expect(customerProblem('', 'Sharma Ji', ledgers, undefined, true)).toEqual({ kind: 'customer-pending' });
    expect(customerProblem('', 'Sharma Ji', ledgers, { name: 'Sharma Ji', found: null }, true)).toEqual({ kind: 'customer-pending' });
    expect(customerProblem('', 'Sharma Ji', ledgers, { name: 'Sharma Ji', found: [] }, true)).toEqual({ kind: 'customer-unsaved', name: 'Sharma Ji' });
    /* An answer about another name does not count. */
    expect(customerProblem('', 'Sharma Ji', ledgers, { name: 'Sharma', found: [] }, true)).toEqual({ kind: 'customer-pending' });
  });

  it('uses what the server found: a partial name that only it knows', () => {
    const found = [{ id: 900, name: 'Sharma Ji Traders', gst: '' }];
    expect(customerProblem('', 'Sharma Ji', ledgers, { name: 'Sharma Ji', found }, true)).toEqual({ kind: 'customer-ambiguous', name: 'Sharma Ji', count: 1 });
  });
});
