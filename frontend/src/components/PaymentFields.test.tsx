import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { paymentAmountProblem } from '../utils/paymentDate';
import { PaymentAmountField, PaymentDateField } from './PaymentFields';

beforeEach(() => {
  vi.useFakeTimers();
  // 02:30 IST on 16 Dec, still 15 Dec in UTC.
  vi.setSystemTime(new Date('2026-12-15T21:00:00Z'));
});
afterEach(() => vi.useRealTimers());

describe('PaymentDateField (issue 1809)', () => {
  it('stops the datetime picker at the end of today in India', () => {
    const html = renderToString(<PaymentDateField id="pay-date" type="datetime-local" value="2026-12-16T02:30" onChange={() => {}} />);
    expect(html).toContain('type="datetime-local"');
    expect(html).toContain('max="2026-12-16T23:59"');
    expect(html).not.toContain('aria-invalid');
    expect(html).not.toContain('field-error');
  });

  it('stops the date picker at today in India', () => {
    const html = renderToString(<PaymentDateField id="entry-date" type="date" value="2026-12-16" onChange={() => {}} />);
    expect(html).toContain('max="2026-12-16"');
  });

  it('shows the error under the field, marked invalid and pointed to', () => {
    const html = renderToString(
      <PaymentDateField id="pay-date" type="datetime-local" value="2026-12-17T10:00" error="The payment date can’t be after today." onChange={() => {}} />,
    );
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain('aria-describedby="pay-date-error"');
    expect(html).toMatch(/<small id="pay-date-error" class="field-error" role="alert">The payment date can(’|&#x27;)t be after today\.<\/small>/);
    expect(html.indexOf('<input')).toBeLessThan(html.indexOf('field-error'));
  });
});

describe('PaymentAmountField (issue 1809)', () => {
  it('marks an amount problem the same way', () => {
    const html = renderToString(<PaymentAmountField id="pay-amount" value={0} error="Enter an amount more than 0" onChange={() => {}} />);
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain('aria-describedby="pay-amount-error"');
    expect(html).toContain('Enter an amount more than 0');
  });

  it('shows the too-big message under the box', () => {
    const html = renderToString(<PaymentAmountField id="pay-amount" value={1000000000000} error={paymentAmountProblem(1000000000000)} onChange={() => {}} />);
    expect(html).toMatch(/<small id="pay-amount-error" class="field-error" role="alert">Enter an amount up to ₹9,99,99,999\.99<\/small>/);
    expect(html.indexOf('<input')).toBeLessThan(html.indexOf('field-error'));
  });

  it('has no message, aria-invalid or aria-describedby once the amount is fixed', () => {
    const html = renderToString(<PaymentAmountField id="pay-amount" value={99999999.99} error={paymentAmountProblem(99999999.99)} onChange={() => {}} />);
    expect(html).not.toContain('field-error');
    expect(html).not.toContain('aria-invalid');
    expect(html).not.toContain('aria-describedby');
  });
});
