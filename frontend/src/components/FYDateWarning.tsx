import { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useFY } from '../context/FYContext';
import { fyDateWarning } from '../utils/fyDateWarning';
import NewFinancialYearDialog from './NewFinancialYearDialog';
import StatusToasts from './StatusToasts';

/**
 * Yellow hint under a document date field. `outcome` finishes "The … will still be ...".
 * For a date after the last year, admins get a button that opens New Financial Year
 * with that year filled in (#1709). The dialog sits outside the note, which goes as
 * soon as the year exists.
 */
export default function FYDateWarning({ date, outcome }: { date: string | undefined; outcome: string }) {
  const { fyList, activeFY } = useFY();
  const { isAdmin } = useAuth();
  const [dialogYear, setDialogYear] = useState<number | null>(null);
  const [success, setSuccess] = useState('');
  const note = fyDateWarning(
    date ?? '',
    fyList,
    activeFY,
    (label) => `⚠️ This date is outside the active financial year (${label}). ${outcome}`,
    isAdmin,
  );

  let shown = null;
  if (note !== null && note.startYear !== null) {
    const startYear = note.startYear;
    shown = (
      <div className="field-warning field-warning--action" role="status">
        <p style={{ margin: 0 }}>{note.text}</p>
        <button
          type="button"
          className="button button--primary button--small fy-date-warning__start"
          onClick={() => setDialogYear(startYear)}
        >
          {`Start FY ${startYear}-${String(startYear + 1).slice(-2)}`}
        </button>
      </div>
    );
  } else if (note !== null) {
    shown = <p className="field-warning">{note.text}</p>;
  }

  return (
    <>
      {shown}
      <NewFinancialYearDialog
        open={dialogYear !== null}
        defaultStartYear={dialogYear ?? undefined}
        onClose={() => setDialogYear(null)}
        onCreated={(label) => setSuccess(`FY ${label} started.`)}
      />
      {success ? (
        <StatusToasts success={success} onClearSuccess={() => setSuccess('')} onClearError={() => undefined} />
      ) : null}
    </>
  );
}
