import type { LateNoteWarning as Warning } from '../../utils/creditNoteDeadline';

/** The box under the invoice list for a note that won't reduce GST (#1808). Never blocks saving. */
export default function LateNoteWarning({ warning }: { warning: Warning }) {
  return (
    <p className="field-warning credit-note-late-warning" role="status">
      <span><strong>{warning.headline}</strong> {warning.body}</span>
    </p>
  );
}
