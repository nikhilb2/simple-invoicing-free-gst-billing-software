import { describe, expect, it } from 'vitest';
import { renderToString } from 'react-dom/server';
import SendEmailModal, { emailSentMessage } from './SendEmailModal';

describe('emailSentMessage', () => {
  it('names the recipient for each kind of email', () => {
    expect(emailSentMessage('invoice', 'billing@example.com')).toBe('Invoice emailed to billing@example.com');
    expect(emailSentMessage('statement', 'a@b.in')).toBe('Statement emailed to a@b.in');
    expect(emailSentMessage('reminder', 'a@b.in')).toBe('Payment reminder emailed to a@b.in');
    expect(emailSentMessage('salesReport', 'ravi.kumar@example.com')).toBe('Sales report emailed to ravi.kumar@example.com');
  });
});

describe('SendEmailModal', () => {
  it('opens on the form, not on a sent message', () => {
    const html = renderToString(
      <SendEmailModal
        type="invoice"
        entityId={1}
        defaultTo="billing@example.com"
        defaultSubject="Invoice 1"
        onClose={() => {}}
        onSuccess={() => {}}
        onError={() => {}}
      />,
    );
    expect(html).toContain('Send Email');
    expect(html).not.toContain('emailed to');
  });

  const salesReport = (defaultTo: string) =>
    renderToString(
      <SendEmailModal
        type="salesReport"
        entityId={4}
        defaultTo={defaultTo}
        defaultSubject="Sales report from Sharma Traders: 1 Dec 2026 to 7 Dec 2026 (unpaid bills)"
        fromDate="2026-12-01"
        toDate="2026-12-07"
        status="unpaid"
        toHint={defaultTo ? undefined : 'Ravi Kumar has no email saved.'}
        messageHint="The PDF (sales-report-ravi-kumar-2026-12-01-to-2026-12-07-unpaid.pdf) is attached."
        canSendTo={(to) => to.includes('.')}
        onClose={() => {}}
        onSuccess={() => {}}
        onError={() => {}}
      />,
    );

  it('for a sales report: Send Email, the saved address and subject, and the PDF line under Message', () => {
    const html = salesReport('ravi.kumar@example.com');
    expect(html).toContain('>Send Email</h2>');
    expect(html).toContain('value="ravi.kumar@example.com"');
    expect(html).toContain('value="Sales report from Sharma Traders: 1 Dec 2026 to 7 Dec 2026 (unpaid bills)"');
    expect(html).toMatch(/placeholder="Optional custom message\.\.\."><\/textarea><p class="field-hint" style="margin:0">The PDF \(sales-report-ravi-kumar-2026-12-01-to-2026-12-07-unpaid\.pdf\) is attached\.<\/p>/);
    expect(html).not.toContain('has no email saved');
    expect(html).toMatch(/<button type="submit" class="button button--primary">Send Email<\/button>/);
  });

  it('for a sales report with no email saved: an empty To, the line under it, and Send Email off', () => {
    const html = salesReport('');
    expect(html).toMatch(/placeholder="recipient@example\.com" value=""\/><p class="field-hint" style="margin:0">Ravi Kumar has no email saved\.<\/p>/);
    expect(html).toMatch(/<button type="submit" class="button button--primary" disabled="">Send Email<\/button>/);
  });
});
