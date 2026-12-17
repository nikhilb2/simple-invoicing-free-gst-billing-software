import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import EditedBillsNotice from './EditedBillsNotice';
import { editedBillsNotice } from '../../utils/creditNoteEditedBills';

describe('EditedBillsNotice', () => {
  it('is a status box in the late note box class, with the first sentence in bold', () => {
    const html = renderToStaticMarkup(<EditedBillsNotice notice={editedBillsNotice(['INV-2026-001'])} />);
    expect(html).toContain('role="status"');
    expect(html).toContain('class="field-warning credit-note-edited-warning"');
    expect(html).toContain('<strong>INV-2026-001 was taken off: it was edited after you picked it.</strong> Tick it again and check the quantity.');
  });

  it('keeps an empty status region on the page, so a screen reader hears the text arrive', () => {
    const html = renderToStaticMarkup(<EditedBillsNotice notice={null} />);
    expect(html).toBe('<div role="status" aria-live="polite"></div>');
  });
});
