import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import type { PdfPaper } from '../types/api';
import { isRollPaper, printSizeName } from '../utils/paper';
import { useDialogFocus } from '../hooks/useDialogFocus';
import ModalCloseButton from './ModalCloseButton';

type PrintTipsDialogProps = {
  paper: PdfPaper;
  onClose: () => void;
  /** Print had to open the PDF in a new tab (many phone PDF viewers refuse print()). */
  openedInNewTab?: boolean;
};

/**
 * What to set in the browser's print window. The app cannot set any of it, so this says it
 * once, for the paper that is active. Rendered in a portal so it covers the whole preview.
 */
export default function PrintTipsDialog({ paper, onClose, openedInNewTab = false }: PrintTipsDialogProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const gotItRef = useRef<HTMLButtonElement>(null);
  useDialogFocus(panelRef, { initialFocus: gotItRef });

  // Escape closes this dialog only. The preview behind listens for Escape on window too, so
  // listen first (capture) and stop the key there, or the same press would close the preview.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      onClose();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onClose]);

  const roll = isRollPaper(paper);
  const dialog = (
    <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="print-tips-title" onClick={onClose}>
      <div ref={panelRef} tabIndex={-1} className="modal-panel print-tips" onClick={(e) => e.stopPropagation()}>
        <div className="panel__header">
          <h2 id="print-tips-title" className="nav-panel__title">Print tips</h2>
          <ModalCloseButton onClick={onClose} label="Close print tips" />
        </div>
        <ol className="print-tips__steps">
          <li><strong>Printer:</strong> {roll ? 'pick your roll printer.' : 'pick your printer.'}</li>
          <li><strong>Paper size:</strong> {printSizeName(paper)}.</li>
          <li><strong>Margins:</strong> None. <strong>Scale:</strong> 100%.</li>
          {openedInNewTab ? <li>On a phone the PDF opens in a new tab. Use the browser menu → Print there.</li> : null}
        </ol>
        <p className="muted-text print-tips__note">
          The app can&apos;t choose the printer for you; your browser remembers the last one.
        </p>
        <div className="button-row print-tips__footer">
          <button ref={gotItRef} type="button" className="button button--primary" onClick={onClose}>Got it</button>
        </div>
      </div>
    </div>
  );
  return typeof document === 'undefined' ? dialog : createPortal(dialog, document.body);
}
