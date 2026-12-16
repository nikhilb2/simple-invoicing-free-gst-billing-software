import { useEffect, useRef, useState } from 'react';
import { fetchLedgerById } from '../../features/invoices/api';
import { useAuthStore } from '../../store/useAuthStore';
import type { Ledger } from '../../types/api';
import {
  NEW_CREDIT_NOTE_DRAFT_FORM,
  creditNoteDraftFrom,
  creditNoteDraftReadiness,
  creditNoteDraftSnapshot,
  creditNoteNoticeLines,
  creditNoteOpenDecision,
  hasRealCreditNoteInput,
  isCreditNoteDraft,
  restoreCreditNoteDraft,
  serialTickCount,
  type CreditNoteDraft,
  type CreditNoteDraftBill,
  type CreditNoteDraftState,
  type RestoredCreditNote,
} from '../../utils/creditNoteDraft';
import { clearFormDraft, formDraftKey, localDraftStorage, readFormDraft, writeFormDraft } from '../../utils/formDraft';
import { activeCompanyId } from '../../utils/getStarted';

/**
 * Keeps an unfinished New credit note in the browser (#870, step 5).
 *
 * The dialog is part of the Credit / Debit Notes page, so the form can come back in two
 * ways: the page opens it again (a reload, or the user left and came back), or the dialog
 * is closed with the cross or Esc and opened again with the page still there.
 *
 * Nothing is written until the user touches the dialog, so opening and closing it never
 * replaces or clears a kept draft, whatever the page's own effects do to the form (they
 * drop a cancelled bill, untick a bill with nothing left to return, and so on).
 */

type Notice = { savedAt: number } & Pick<
  RestoredCreditNote,
  'droppedInvoices' | 'editedInvoices' | 'returnedInvoices' | 'customerDropped' | 'hadSerialTicks'
>;

type Args = {
  formOpen: boolean;
  /** The lists and any linked bill have arrived. */
  ready: boolean;
  /** The lists did not arrive. An empty list is not "the bill was cancelled", so the draft is left alone. */
  listsFailed: boolean;
  /** What the address names. */
  link: { ledgerId: string; invoiceId: string };
  invoices: readonly CreditNoteDraftBill[];
  ledgers: readonly Pick<Ledger, 'id'>[];
  onLedgerFound: (ledger: Ledger) => void;
  state: Omit<CreditNoteDraftState, 'ticksDropped' | 'invoices'>;
  /** Puts the restored form in. */
  apply: (restored: RestoredCreditNote) => void;
  /** Empties the form and takes the customer and bill out of the address. */
  blank: () => void;
};

function isNotFound(error: unknown): boolean {
  return (error as { response?: { status?: number } } | null)?.response?.status === 404;
}

export function useCreditNoteDraft(args: Args) {
  const userId = useAuthStore((store) => store.userId);
  const profileLoaded = useAuthStore((store) => store.profileLoaded);
  const draftKey = formDraftKey(userId, activeCompanyId(), NEW_CREDIT_NOTE_DRAFT_FORM);
  const readiness = creditNoteDraftReadiness({ listsReady: args.ready, draftKey, profileLoaded });

  /* The ticks go when the dialog closes; the draft still has to say there were some. */
  const [ticksDropped, setTicksDropped] = useState(false);
  const ticked = serialTickCount(args.state.serialTicks);
  useEffect(() => {
    if (args.state.invoiceIds.length === 0 || args.state.noteType === 'discount') setTicksDropped(false);
  }, [args.state.invoiceIds.length, args.state.noteType]);

  const current: CreditNoteDraft = creditNoteDraftFrom({ ...args.state, invoices: args.invoices, ticksDropped });
  const snapshot = creditNoteDraftSnapshot(current);
  /* A tick is a change too, though the draft keeps only that there were ticks. */
  const signature = `${snapshot}#${ticked}`;

  const latest = useRef({ current, snapshot, signature, args });
  /* Declared first, so every effect below reads this render's form. */
  useEffect(() => { latest.current = { current, snapshot, signature, args }; });

  const [notice, setNotice] = useState<Notice | null>(null);
  /** Bumped by Start fresh so the customer box starts empty. */
  const [freshStart, setFreshStart] = useState(0);
  /** Whether the open dialog has been settled: restored, kept as it is, or left to its link. */
  const [decided, setDecided] = useState(false);
  /** The user has touched the dialog since it opened; writing and the notice's end wait for it. */
  const armed = useRef(false);
  const baseSignature = useRef('');
  const savedSnapshot = useRef('');
  /** What is in the form came from a link that won over a kept draft. */
  const linkWon = useRef(false);
  /** The note was saved: what is left in the form is not a kept form. */
  const discarded = useRef(false);
  const pending = useRef<{ key: string; draft: CreditNoteDraft } | null>(null);

  function flush() {
    const waiting = pending.current;
    pending.current = null;
    if (!waiting) return;
    if (hasRealCreditNoteInput(waiting.draft)) writeFormDraft(waiting.key, waiting.draft, localDraftStorage());
    else clearFormDraft(waiting.key, localDraftStorage());
  }

  function arm() {
    if (armed.current) return;
    armed.current = true;
    discarded.current = false;
    baseSignature.current = latest.current.signature;
    savedSnapshot.current = latest.current.snapshot;
  }

  /* Open: restore the kept draft, keep the form on screen, or let the link win. */
  useEffect(() => {
    if (!args.formOpen) {
      if (decided) setDecided(false);
      return undefined;
    }
    if (decided) return undefined;
    if (readiness === 'cannot-keep') {
      setDecided(true);
      return undefined;
    }
    if (readiness === 'wait') return undefined;
    let cancelled = false;
    const now = latest.current;
    flush();
    const stored = readFormDraft<unknown>(draftKey, localDraftStorage());
    const keptDraft = stored && isCreditNoteDraft(stored.value) ? { savedAt: stored.savedAt, value: stored.value } : null;
    const formHasInput = hasRealCreditNoteInput(now.current) && !discarded.current;
    const decision = creditNoteOpenDecision({
      link: now.args.link,
      stored: keptDraft?.value ?? null,
      formHasInput,
      formIsUntouchedLink: linkWon.current && (!armed.current || now.signature === baseSignature.current),
    });

    (async () => {
      let restored: RestoredCreditNote | null = null;
      if (decision === 'restore' && keptDraft) {
        const ledgerIds = new Set(now.args.ledgers.map((entry) => String(entry.id)));
        if (keptDraft.value.ledgerId && !ledgerIds.has(keptDraft.value.ledgerId)) {
          /* Past the first 500 customers the list doesn't have them: ask for this one. */
          try {
            const found = await fetchLedgerById(Number(keptDraft.value.ledgerId));
            if (cancelled) return;
            now.args.onLedgerFound(found);
            ledgerIds.add(String(found.id));
          } catch (error) {
            if (cancelled) return;
            if (!isNotFound(error)) ledgerIds.add(keptDraft.value.ledgerId);
          }
        }
        restored = restoreCreditNoteDraft(keptDraft.value, { ledgerIds, invoices: now.args.invoices });
        if (!restored) clearFormDraft(draftKey, localDraftStorage());
      }
      armed.current = false;
      if (restored && keptDraft) {
        linkWon.current = false;
        now.args.apply(restored);
        setTicksDropped(restored.hadSerialTicks);
        setNotice({
          savedAt: keptDraft.savedAt,
          droppedInvoices: restored.droppedInvoices,
          editedInvoices: restored.editedInvoices,
          returnedInvoices: restored.returnedInvoices,
          customerDropped: restored.customerDropped,
          hadSerialTicks: restored.hadSerialTicks,
        });
      } else if (decision === 'notice-current') {
        linkWon.current = false;
        setNotice({
          savedAt: keptDraft?.savedAt ?? Date.now(),
          droppedInvoices: 0,
          editedInvoices: 0,
          returnedInvoices: 0,
          customerDropped: false,
          hadSerialTicks: now.current.hadSerialTicks,
        });
      } else {
        linkWon.current = Boolean(now.args.link.ledgerId || now.args.link.invoiceId);
        setNotice(null);
      }
      setDecided(true);
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reads the form as it is when the dialog opens
  }, [args.formOpen, readiness, decided]);

  /* Keep the form about 500 ms after the last change. A form with no real input clears the draft. */
  useEffect(() => {
    if (!draftKey || !armed.current || !decided) return undefined;
    if (snapshot === savedSnapshot.current) {
      pending.current = null;
      return undefined;
    }
    pending.current = { key: draftKey, draft: current };
    const timer = window.setTimeout(() => {
      savedSnapshot.current = snapshot;
      flush();
    }, 500);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the snapshot stands for the draft
  }, [snapshot, draftKey, decided]);

  /* Leaving within the 500 ms (a menu tap, a refresh) must not lose the last edit. */
  useEffect(() => {
    const onPageHide = () => flush();
    window.addEventListener('pagehide', onPageHide);
    return () => {
      window.removeEventListener('pagehide', onPageHide);
      flush();
    };
  }, []);

  /* The notice goes as soon as the user changes anything in the form. */
  useEffect(() => {
    if (notice && armed.current && signature !== baseSignature.current) setNotice(null);
  }, [notice, signature]);

  function startFresh() {
    pending.current = null;
    clearFormDraft(draftKey, localDraftStorage());
    setNotice(null);
    setTicksDropped(false);
    linkWon.current = false;
    armed.current = false;
    args.blank();
    setFreshStart((count) => count + 1);
  }

  return {
    /** The dialog is open but not settled yet: show the loading message, not a form that is about to change. */
    restoring: args.formOpen && !decided && !args.listsFailed,
    notice: notice && draftKey ? { ...notice, extraLines: creditNoteNoticeLines(notice) } : null,
    freshStart,
    startFresh,
    /** Put these on the dialog: the first touch (a tap, a key, pasted or dictated text) is what lets the form be written. */
    interactionProps: { onPointerDownCapture: arm, onKeyDownCapture: arm, onInputCapture: arm, onChangeCapture: arm },
    /** The dialog is closing with ticks in it: they go, the draft remembers there were some. */
    closing(hadTicks: boolean) {
      if (hadTicks) setTicksDropped(true);
    },
    /** The note was saved: the kept copy is done with, and nothing is written for what is left of the form. */
    saved() {
      pending.current = null;
      clearFormDraft(draftKey, localDraftStorage());
      armed.current = false;
      discarded.current = true;
      linkWon.current = false;
      setNotice(null);
      setTicksDropped(false);
    },
  };
}
