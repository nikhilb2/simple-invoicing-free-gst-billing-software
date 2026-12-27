import type { ReactNode } from 'react';
import { paymentDateMax, type PaymentDateInputType } from '../utils/paymentDate';

/** The Amount and Date fields of the receipt, payment and Cash & Bank forms, with their field errors (#1809). */

function describedBy(id: string, error?: string) {
  return error ? { 'aria-invalid': true as const, 'aria-describedby': `${id}-error` } : {};
}

function FieldError({ id, error }: { id: string; error?: string }) {
  return error ? (
    <small id={`${id}-error`} className="field-error" role="alert">
      {error}
    </small>
  ) : null;
}

export function PaymentAmountField({
  id,
  value,
  error,
  onChange,
  onBlur,
}: {
  id: string;
  value: number;
  error?: string;
  onChange: (amount: number) => void;
  /** The form checks the amount when the person leaves the box. */
  onBlur?: () => void;
}) {
  return (
    <div className="field">
      <label htmlFor={id}>Amount</label>
      <input
        id={id}
        className="input"
        type="number"
        min="0.01"
        step="0.01"
        value={value || ''}
        onChange={(e) => onChange(parseFloat(e.target.value) || 0)}
        onBlur={onBlur}
        {...describedBy(id, error)}
      />
      <FieldError id={id} error={error} />
    </div>
  );
}

export function PaymentDateField({
  id,
  type,
  value,
  error,
  onChange,
  children,
}: {
  id: string;
  type: PaymentDateInputType;
  value: string;
  error?: string;
  onChange: (value: string) => void;
  /** Shown under the field, e.g. the financial-year warning. */
  children?: ReactNode;
}) {
  return (
    <div className="field">
      <label htmlFor={id}>Date</label>
      <input
        id={id}
        className="input"
        type={type}
        max={paymentDateMax(type)}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        {...describedBy(id, error)}
      />
      <FieldError id={id} error={error} />
      {children}
    </div>
  );
}
