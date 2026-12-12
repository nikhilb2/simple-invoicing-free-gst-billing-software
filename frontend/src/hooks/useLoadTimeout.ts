import { useCallback, useEffect, useState } from 'react';
import { COMPANY_LOAD_TIMEOUT_MS } from '../utils/companySetup';

/**
 * True once `waiting` has stayed true for `ms`. Back to false when the wait
 * ends, or on `restart()` (Try again while the old request is still hanging).
 */
export function useLoadTimeout(waiting: boolean, ms = COMPANY_LOAD_TIMEOUT_MS): [boolean, () => void] {
  const [timedOut, setTimedOut] = useState(false);
  const [round, setRound] = useState(0);

  useEffect(() => {
    if (!waiting) {
      setTimedOut(false);
      return undefined;
    }
    const timer = window.setTimeout(() => setTimedOut(true), ms);
    return () => window.clearTimeout(timer);
  }, [waiting, ms, round]);

  const restart = useCallback(() => {
    setTimedOut(false);
    setRound((current) => current + 1);
  }, []);

  return [timedOut, restart];
}
