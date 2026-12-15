import { useState } from 'react';
import { History } from 'lucide-react';
import { keptDraftDroppedLines, keptDraftWhen } from '../utils/newInvoiceDraft';

type Props = {
  title: string;
  savedAt: number;
  /** The label of the form's real Save button, named in the body. */
  saveLabel: string;
  droppedItems: number;
  customerDropped: boolean;
  /** Lines of the form's own, under the dropped-item lines (a credit note's cancelled bills, its serial numbers). */
  extraLines?: string[];
  onStartFresh: () => void;
};

/** "We kept your unfinished …" (#870): shared by the bill composer and the delivery challan form. */
export default function KeptDraftNotice({ title, savedAt, saveLabel, droppedItems, customerDropped, extraLines = [], onStartFresh }: Props) {
  const [now] = useState(() => Date.now());
  return (
    <div className="repeat-notice" role="status" data-testid="kept-draft-notice">
      <p className="repeat-notice__title">
        <History size={16} aria-hidden="true" />
        {title}
      </p>
      <p className="repeat-notice__body">
        From {keptDraftWhen(savedAt, now)}. Check it, then tap <strong>{saveLabel}</strong>.
      </p>
      {[...keptDraftDroppedLines(droppedItems, customerDropped), ...extraLines].map((line) => (
        <p className="repeat-notice__body" key={line}>{line}</p>
      ))}
      <button type="button" className="link-button link-button--tap" onClick={onStartFresh}>Start fresh</button>
    </div>
  );
}
