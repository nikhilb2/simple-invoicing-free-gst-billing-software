import { useEffect, useRef, useState } from 'react';
import type { PdfPaper } from '../types/api';
import { PAPER_LABELS, printHint } from '../utils/paper';
import { lastPrintOpenedNewTab } from '../utils/printPdf';
import PrintTipsDialog from './PrintTipsDialog';

type PrintPaperStripProps = {
  paper: PdfPaper;
  menuOpen: boolean;
  /** Opens the preview's "…" menu, where the Paper select lives. */
  onOpenMenu: () => void;
};

/**
 * Under a preview's toolbar: which paper Print will use, a way to change it, and what to set
 * in the browser's print window for that paper. Put it right after `PreviewToolbar`.
 */
export default function PrintPaperStrip({ paper, menuOpen, onOpenMenu }: PrintPaperStripProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const tipsLinkRef = useRef<HTMLButtonElement>(null);
  const [focusPaper, setFocusPaper] = useState(false);
  const [tipsOpen, setTipsOpen] = useState(false);
  const [tipsOpenedInNewTab, setTipsOpenedInNewTab] = useState(false);
  const wasTipsOpen = useRef(false);

  // "Change" opens the menu; the select only exists once it is open, so focus it afterwards.
  useEffect(() => {
    if (!focusPaper || !menuOpen) return;
    rootRef.current?.closest('.modal-panel')?.querySelector<HTMLSelectElement>('.paper-picker__select')?.focus();
    setFocusPaper(false);
  }, [focusPaper, menuOpen]);

  // The dialog hands focus back to what had it, which is nothing on Safari: send it to the link.
  useEffect(() => {
    if (wasTipsOpen.current && !tipsOpen) tipsLinkRef.current?.focus();
    wasTipsOpen.current = tipsOpen;
  }, [tipsOpen]);

  const hint = printHint(paper);
  const shortHint = printHint(paper, true);

  return (
    <div className="print-paper-strip no-print" ref={rootRef}>
      <div className="print-paper-strip__row">
        <span className="muted-text">
          Paper: <b className="print-paper-strip__paper">{PAPER_LABELS[paper]}</b>
          {' · '}
          <button
            type="button"
            className="link-button"
            onClick={() => {
              setFocusPaper(true);
              onOpenMenu();
            }}
          >
            Change
          </button>
        </span>
        <button
          ref={tipsLinkRef}
          type="button"
          className="link-button"
          onClick={() => {
            setTipsOpenedInNewTab(lastPrintOpenedNewTab());
            setTipsOpen(true);
          }}
        >
          Print tips
        </button>
      </div>
      {hint ? (
        <p className="muted-text print-paper-strip__hint">
          <span className="print-paper-strip__hint-long">{hint}</span>
          <span className="print-paper-strip__hint-short">{shortHint}</span>
        </p>
      ) : null}
      {tipsOpen ? (
        <PrintTipsDialog paper={paper} openedInNewTab={tipsOpenedInNewTab} onClose={() => setTipsOpen(false)} />
      ) : null}
    </div>
  );
}
