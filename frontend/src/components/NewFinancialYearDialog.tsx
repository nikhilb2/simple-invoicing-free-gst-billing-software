import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import axios from 'axios';
import { AnimatePresence, motion } from 'framer-motion';
import ModalCloseButton from './ModalCloseButton';
import { useFY } from '../context/FYContext';
import { checkNewFyStartYear, fyDateRangeText, fyLabel } from '../utils/newFinancialYear';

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
  const [serverError, setServerError] = useState('');
  const [warnings, setWarnings] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  // Create first asks once, inside the same box, because an added year
  // cannot be renamed or deleted (#1689).
  const [confirming, setConfirming] = useState(false);
  const [createTapped, setCreateTapped] = useState(false);

  const existingStartYears = fyList.map((fy) => Number(fy.start_date.slice(0, 4)));
  const check = checkNewFyStartYear(startYear, existingStartYears, new Date());
  // The message shows once 4 digits are typed, and when Create is tapped
  // with anything else in the field. A server failure shows under the
  // field too, after going back from the confirm step.
  const fieldError =
    (!check.ok && (startYear.trim().length >= 4 || createTapped) ? check.error : '') || serverError;

  useEffect(() => {
    if (!open) return;
    setStartYear(defaultStartYear === undefined ? '' : String(defaultStartYear));
    setServerError('');
    setWarnings([]);
    setConfirming(false);
    setCreateTapped(false);
  }, [open, defaultStartYear]);

  const createNewFY = async () => {
    if (!check.ok) return;
    const { label, start_date, end_date } = fyFromStartYear(check.startYear);
    setServerError('');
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
      setConfirming(false);
      if (axios.isAxiosError(err) && err.response?.status === 409) {
        setServerError(`Financial year ${label} already exists.`);
      } else {
        setServerError('Failed to create financial year. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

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
            {warnings.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                {warnings.map((warning) => (
                  <p key={warning} className="field-warning" role="alert">{warning}</p>
                ))}
                <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end', marginTop: '0.5rem' }}>
                  <button type="button" className="button button--ghost" onClick={onClose}>
                    Close
                  </button>
                </div>
              </div>
            ) : confirming && check.ok ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                <div className="summary-box">
                  <p style={{ margin: 0, fontWeight: 700 }}>
                    Add FY {fyLabel(check.startYear)} ({fyDateRangeText(check.startYear)})?
                  </p>
                  <p style={{ margin: '0.5rem 0 0', color: 'var(--muted)' }}>
                    Once added, a financial year can't be renamed or deleted.
                  </p>
                </div>
                <div className="button-row" style={{ justifyContent: 'flex-end', marginTop: '0.5rem' }}>
                  <button
                    type="button"
                    className="button button--ghost"
                    disabled={submitting}
                    onClick={() => setConfirming(false)}
                  >
                    Go back
                  </button>
                  <button
                    type="button"
                    className="button button--primary"
                    disabled={submitting}
                    onClick={createNewFY}
                  >
                    {submitting ? 'Creating…' : `Add FY ${fyLabel(check.startYear)}`}
                  </button>
                </div>
              </div>
            ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                // React events cross portals: a composer form around the button must not submit too.
                e.stopPropagation();
                setCreateTapped(true);
                if (!check.ok) return;
                setServerError('');
                setConfirming(true);
              }}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                <label style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', fontSize: '0.875rem', fontWeight: 500 }}>
                  Starting year (e.g. 2025)
                  <input
                    id="new-fy-start-year"
                    className="input"
                    type="number"
                    value={startYear}
                    onChange={(e) => {
                      setStartYear(e.target.value);
                      setServerError('');
                    }}
                    aria-invalid={fieldError ? true : undefined}
                    aria-describedby={fieldError ? 'new-fy-start-year-error' : undefined}
                    autoFocus
                  />
                  {fieldError && (
                    <span id="new-fy-start-year-error" className="field-error field-error--block" role="alert">
                      {fieldError}
                    </span>
                  )}
                </label>
                {check.ok && (
                  <p style={{ fontSize: '0.825rem', opacity: 0.7, margin: 0 }}>
                    FY {fyLabel(check.startYear)} · {fyDateRangeText(check.startYear)}
                  </p>
                )}
                <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end', marginTop: '0.5rem' }}>
                  <button type="button" className="button button--ghost" onClick={onClose}>
                    Cancel
                  </button>
                  <button type="submit" className="button button--primary">
                    Create
                  </button>
                </div>
              </div>
            </form>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
