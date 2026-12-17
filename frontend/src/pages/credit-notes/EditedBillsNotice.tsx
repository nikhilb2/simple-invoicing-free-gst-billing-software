import type { EditedBillsNotice as Notice } from '../../utils/creditNoteEditedBills';

/**
 * The box under the invoice list for a bill edited after it was ticked (#1818). The status
 * region is always on the page, so a screen reader hears the box fill in; empty, it takes no room.
 */
export default function EditedBillsNotice({ notice, boxRef }: { notice: Notice | null; boxRef?: React.Ref<HTMLDivElement> }) {
  return (
    <div role="status" aria-live="polite" ref={boxRef}>
      {notice ? (
        <p className="field-warning credit-note-edited-warning">
          <span><strong>{notice.headline}</strong> {notice.body}</span>
        </p>
      ) : null}
    </div>
  );
}
