import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import LateNoteWarning from './LateNoteWarning';
import { lateNoteWarning } from '../../utils/creditNoteDeadline';

describe('LateNoteWarning', () => {
  it('is a status box with the first sentence in bold', () => {
    const warning = lateNoteWarning('2026-12-16', [{ id: 1, invoice_number: 'INV-2025-001', invoice_date: '2025-08-10' }], 'Ravi Stores');
    expect(warning).not.toBeNull();
    const html = renderToStaticMarkup(<LateNoteWarning warning={warning!} />);
    expect(html).toContain('class="field-warning credit-note-late-warning"');
    expect(html).toContain('role="status"');
    expect(html).toContain('<strong>This credit note won’t reduce your GST.</strong> INV-2025-001 is past its GST deadline, 30-11-2026.');
  });
});
