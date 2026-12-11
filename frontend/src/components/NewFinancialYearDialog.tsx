import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import axios from 'axios';
import { AnimatePresence, motion } from 'framer-motion';
import ModalCloseButton from './ModalCloseButton';
import { useFY } from '../context/FYContext';

function fyFromStartYear(year: number) {
  const end = year + 1;
  return {
    label: `${year}-${String(end).slice(-2)}`,
    start_date: `${year}-04-01`,
    end_date: `${end}-03-31`,
  };
}

type Props = {
  open: boolean;
  onClose: () => void;
  /** Fills "Starting year" when the dialog opens, e.g. from the year-end box (#1709). */
  defaultStartYear?: number;
  /** Created with no warnings to read; the dialog has already closed. */
  onCreated?: (label: string) => void;
};

/**
 * The New Financial Year dialog, moved out of SidebarFYSwitcher so the dashboard
 * box and the composer note can open it too (#1709). Behaviour is unchanged: it
 * only creates the year, it never switches to it.
 *
 * Portalled to document.body: the sidebar takes `transform` on mobile, which would
 * make an inline .modal-overlay slide with the drawer, and the composer wraps its
 * fields in a <form> whose submit must not see this one's.
 */
export default function NewFinancialYearDialog({ open, onClose, defaultStartYear, onCreated }: Props) {
  const { fyList, createFY } = useFY();
  const [startYear, setStartYear] = useState('');
  const [error, setError] = useState('');
  const [warnings, setWarnings] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setStartYear(defaultStartYear === undefined ? '' : String(defaultStartYear));
    setError('');
    setWarnings([]);
  }, [open, defaultStartYear]);

  // Escape closes this dialog only. It can open over another dialog (the invoice
  // modal, a payment dialog) whose own Escape handler listens on window too, so the
  // key is caught in the capture phase and kept from reaching them.
  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      onClose();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, onClose]);

  // Server rendering (the Node tests) has no document to portal into.
  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          className="modal-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
        >
          <motion.div
            className="modal-panel"
            role="dialog"
            aria-modal="true"
            aria-label="Create new financial year"
            initial={{ scale: 0.95, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.95, opacity: 0 }}
            transition={{ duration: 0.2 }}
            style={{ maxWidth: '28rem' }}
          >
            <div className="panel__header">
              <h2 className="nav-panel__title">New Financial Year</h2>
              <ModalCloseButton onClick={onClose} label="Close new financial year" />
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                // React events cross portals: a composer form around the button must not submit too.
                e.stopPropagation();
                const yr = parseInt(startYear, 10);
                if (isNaN(yr) || yr < 2000 || yr > 2099) {
                  setError('Please enter a valid starting year (2000–2099).');
                  return;
                }
                const { label, start_date, end_date } = fyFromStartYear(yr);
                if (fyList.some((fy) => fy.label === label)) {
                  setError(`Financial year ${label} already exists.`);
                  return;
                }
                setError('');
                setSubmitting(true);
                try {
                  const created = await createFY(label, start_date, end_date);
                  // Created either way, but these need reading before the dialog goes.
                  if (created.length > 0) {
                    setWarnings(created);
                  } else {
                    onClose();
                    onCreated?.(label);
                  }
                } catch (err) {
                  if (axios.isAxiosError(err) && err.response?.status === 409) {
                    setError(`Financial year ${label} already exists.`);
                  } else {
                    setError('Failed to create financial year. Please try again.');
                  }
                } finally {
                  setSubmitting(false);
                }
              }}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.875rem', fontWeight: 500 }}>
                  Starting year (e.g. 2025)
                  <input
                    className="input"
                    type="number"
                    min="2000"
                    max="2099"
                    value={startYear}
                    onChange={(e) => setStartYear(e.target.value)}
                    autoFocus
                  />
                </label>
                {startYear && (() => {
                  const yr = parseInt(startYear, 10);
                  if (!isNaN(yr) && yr >= 2000 && yr <= 2099) {
                    const p = fyFromStartYear(yr);
                    return (
                      <p style={{ fontSize: '0.825rem', opacity: 0.7, margin: 0 }}>
                        FY {p.label} · Apr 1, {yr} → Mar 31, {yr + 1}
                      </p>
                    );
                  }
                  return null;
                })()}
                {error && <p style={{ color: 'var(--error)', fontSize: '0.85rem' }}>{error}</p>}
                {warnings.map((warning) => (
                  <p key={warning} className="field-warning" role="alert">{warning}</p>
                ))}
                <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end', marginTop: '0.5rem' }}>
                  <button type="button" className="button button--ghost" onClick={onClose}>
                    {warnings.length > 0 ? 'Close' : 'Cancel'}
                  </button>
                  {warnings.length === 0 ? (
                    <button type="submit" className="button" disabled={submitting}>
                      {submitting ? 'Creating…' : 'Create'}
                    </button>
                  ) : null}
                </div>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
