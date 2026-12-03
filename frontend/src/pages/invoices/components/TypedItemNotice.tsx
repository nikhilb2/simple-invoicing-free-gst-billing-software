import type { ItemNotice } from '../typedItem';
import { addItemButtonLabel, ambiguousItemMessage, fieldProblemMessage, unsavedItemMessage } from '../composerProblems';

type TypedItemNoticeProps = {
  /** The item box's id (`invoice-product-<line id>`): the block is `<id>-error`, the button `<id>-fix`. */
  boxId: string;
  notice: ItemNotice;
  /** "Add … as a new item": opens the add-item sheet with the line's name and price. */
  onAdd: () => void;
  /** Clicking "Pick one: …" focuses the box, which opens the list on the matches. */
  onFocusBox: () => void;
};

/**
 * What a bill line says under its item box (#1297). A typed name that isn't
 * saved gets its text and an "Add … as a new item" button, and one that is part
 * of several items gets "Pick one: …". Before Create invoice it is a grey hint;
 * after a refused Create invoice the same text and button are the red error.
 * Same markup as the "Allow decimals" fix (#1243), and the button keeps its
 * size in both (styles.css, .line-item__error--rich).
 */
export default function TypedItemNotice({ boxId, notice, onAdd, onFocusBox }: TypedItemNoticeProps) {
  const error = notice.tone === 'error';
  const { problem } = notice;
  if (problem.kind === 'product') {
    return (
      <small id={`${boxId}-error`} className="field-error field-error--block line-item__error line-item__error--product" role="alert">
        {fieldProblemMessage('product')}
      </small>
    );
  }
  const className = `${error ? 'field-error field-error--block' : 'field-hint'} line-item__error line-item__error--product line-item__error--rich`;
  return (
    <div id={`${boxId}-error`} className={className} role={error ? 'alert' : 'status'}>
      {problem.kind === 'item-unsaved' ? (
        <>
          <span>{unsavedItemMessage(problem.name)}</span>
          <button id={`${boxId}-fix`} type="button" className="link-button link-button--tap line-item__fix" onClick={onAdd}>
            {addItemButtonLabel(problem.name)}
          </button>
        </>
      ) : (
        <button type="button" className="link-button link-button--tap line-item__fix line-item__pick-one" onClick={onFocusBox}>{ambiguousItemMessage(problem.name, problem.count)}</button>
      )}
    </div>
  );
}
