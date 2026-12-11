import { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useFY } from '../context/FYContext';
import { activeCompanyId } from '../utils/getStarted';
import { indiaToday } from '../utils/invoiceRepeat';
import { fyYearEndNotice, readFYNoticeDismissed, writeFYNoticeDismissed } from '../utils/fyYearEndNotice';
import NewFinancialYearDialog from './NewFinancialYearDialog';

/**
 * Dashboard box about the next financial year (#1709): from 15 March, before bills
 * stop on 1 April, and from 1 April while the year still isn't started. The button
 * opens New Financial Year with the year filled in; the admin still taps Create.
 *
 * The dialog lives outside the box: once the year is created the list refreshes and
 * the box goes, and the dialog (with any warnings) must not go with it.
 */
export default function FYYearEndNotice({ onStarted }: { onStarted?: (message: string) => void }) {
  const { isAdmin, profileLoaded } = useAuth();
  const { fyList, activeFY, switchFY } = useFY();
  const [dialogYear, setDialogYear] = useState<number | null>(null);
  const [dismissedKey, setDismissedKey] = useState('');
  const today = indiaToday();
  const companyId = activeCompanyId();

  // Until /auth/me answers the role is a guess: show nothing rather than the wrong box.
  const notice = profileLoaded ? fyYearEndNotice(today, fyList, activeFY, isAdmin) : null;
  const key = notice ? `${companyId}:${notice.state}:${notice.label}:${today}` : '';
  const hidden =
    notice === null || (notice.dismissible && (dismissedKey === key || readFYNoticeDismissed(companyId, notice, today)));

  return (
    <>
      {hidden || notice === null ? null : (
        <section
          role="region"
          aria-label="Financial year"
          className={`fy-notice${notice.state === 'C' ? ' fy-notice--danger' : ''}`}
          data-testid="fy-year-end-notice"
          data-state={notice.state}
        >
          <div className="fy-notice__text">
            <h2 className="fy-notice__title">{notice.title}</h2>
            <p className="fy-notice__body">{notice.body}</p>
          </div>
          {notice.action || notice.dismissible ? (
            <div className="fy-notice__actions">
              {notice.action ? (
                <button
                  type="button"
                  className="button button--primary fy-notice__button"
                  onClick={() => {
                    if (notice.action?.kind === 'switch' && notice.action.fyId !== undefined) {
                      void switchFY(notice.action.fyId);
                    } else {
                      setDialogYear(notice.startYear);
                    }
                  }}
                >
                  {notice.action.text}
                </button>
              ) : null}
              {notice.dismissible ? (
                <button
                  type="button"
                  className="link-button fy-notice__dismiss"
                  onClick={() => {
                    writeFYNoticeDismissed(companyId, notice, today);
                    setDismissedKey(key);
                  }}
                >
                  Remind me tomorrow
                </button>
              ) : null}
            </div>
          ) : null}
        </section>
      )}
      <NewFinancialYearDialog
        open={dialogYear !== null}
        defaultStartYear={dialogYear ?? undefined}
        onClose={() => setDialogYear(null)}
        onCreated={(label) => onStarted?.(`FY ${label} started.`)}
      />
    </>
  );
}
