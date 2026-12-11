import { useEffect, useRef } from 'react';
import { DIALOG_SELECTOR, shouldDismissOnDialogOpen, watchUserInput } from '../utils/toastDialog';
import { ERROR_TOAST_MS, SUCCESS_TOAST_MS, scheduleToastDismiss } from '../utils/toastTiming';

type ToastKind = 'success' | 'error';

type ToastProps = {
  kind: ToastKind;
  message: string;
  onDismiss: () => void;
  action?: ToastAction;
};

export type ToastAction = { label: string; onClick: () => void };

type StatusToastsProps = {
  error?: string;
  success?: string;
  onClearError: () => void;
  onClearSuccess: () => void;
  successDurationMs?: number;
  /** `null`: the error stays until the user closes it. */
  errorDurationMs?: number | null;
  /** A button under the error message. */
  errorAction?: ToastAction;
};

function Toast({ kind, message, onDismiss, action }: ToastProps) {
  const title = kind === 'success' ? 'Success notification' : 'Error notification';

  return (
    <div className={`toast toast--${kind}`} role={kind === 'error' ? 'alert' : 'status'} aria-live={kind === 'error' ? 'assertive' : 'polite'}>
      <div className="toast__content">
        <strong className="toast__title">{title}</strong>
        <span className="toast__message">{message}</span>
        {action ? (
          <button type="button" className="toast__action" onClick={action.onClick}>
            {action.label}
          </button>
        ) : null}
      </div>
      <button
        type="button"
        className="toast__dismiss"
        onClick={onDismiss}
        aria-label={`Dismiss ${kind} notification`}
        title="Dismiss notification"
      >
        ×
      </button>
    </div>
  );
}

export default function StatusToasts({
  error,
  success,
  onClearError,
  onClearSuccess,
  successDurationMs = SUCCESS_TOAST_MS,
  errorDurationMs = ERROR_TOAST_MS,
  errorAction,
}: StatusToastsProps) {
  // Callers often pass inline arrows. Reading them through refs keeps a parent re-render
  // (every keystroke in a form) from restarting the countdown.
  const onClearErrorRef = useRef(onClearError);
  const onClearSuccessRef = useRef(onClearSuccess);
  useEffect(() => {
    onClearErrorRef.current = onClearError;
    onClearSuccessRef.current = onClearSuccess;
  });

  useEffect(() => {
    if (!success) {
      return undefined;
    }

    return scheduleToastDismiss(successDurationMs, () => onClearSuccessRef.current());
  }, [success, successDurationMs]);

  // A success already showing when the user opens a dialog is cleared so it cannot cover the
  // dialog (issue 1110). The dialog count is read when this success is first shown (after the
  // commit, so a dialog rendered in the same pass counts as already open); only a later rise
  // clears it, and only after a tap, click or key press since the toast showed. A dialog that
  // opens by itself, like the challan preview after its fetch, keeps the toast (issue 1129).
  useEffect(() => {
    if (!success || typeof MutationObserver === 'undefined') {
      return undefined;
    }

    const userInput = watchUserInput(document);
    let dialogCount = document.querySelectorAll(DIALOG_SELECTOR).length;
    const observer = new MutationObserver(() => {
      const dialogCountAfter = document.querySelectorAll(DIALOG_SELECTOR).length;
      const dismiss = shouldDismissOnDialogOpen({
        kind: 'success',
        successShownBeforeOpen: true,
        dialogCountBefore: dialogCount,
        dialogCountAfter,
        userActedSinceShown: userInput.acted(),
      });
      dialogCount = dialogCountAfter;
      if (dismiss) {
        onClearSuccessRef.current();
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      userInput.stop();
    };
  }, [success]);

  useEffect(() => {
    if (!error) {
      return undefined;
    }

    return scheduleToastDismiss(errorDurationMs, () => onClearErrorRef.current());
  }, [error, errorDurationMs]);

  // An error that was already showing belongs to an earlier action, so a new success replaces
  // it instead of stacking beside it. An error that arrives together with the success stays.
  const errorBeforeRender = useRef(false);
  useEffect(() => {
    if (success && errorBeforeRender.current) {
      onClearError();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a newly shown success should clear
  }, [success]);
  useEffect(() => {
    errorBeforeRender.current = Boolean(error);
  });

  if (!error && !success) {
    return null;
  }

  return (
    <div className="toast-stack" aria-live="polite" aria-atomic="true">
      {error ? <Toast kind="error" message={error} onDismiss={onClearError} action={errorAction} /> : null}
      {success ? <Toast kind="success" message={success} onDismiss={onClearSuccess} /> : null}
    </div>
  );
}
