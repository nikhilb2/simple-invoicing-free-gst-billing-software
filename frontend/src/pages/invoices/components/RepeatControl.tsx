import {
  REPEAT_HINT,
  REPEAT_LABEL,
  REPEAT_SERIAL_HINT,
  REPEAT_UNTIL_HINT,
  repeatDayOptions,
} from '../../../utils/invoiceRepeat';

type RepeatControlProps = {
  checked: boolean;
  /** A line has a serial-tracked product: each unit needs its own serial, so no repeat. */
  serialLines: boolean;
  day: number;
  until: string;
  /** The earliest stop date allowed (the bill date, or the due date of a bill made from a series). */
  untilMin: string;
  untilError: string | null;
  onCheckedChange: (checked: boolean) => void;
  onDayChange: (day: number) => void;
  onUntilChange: (until: string) => void;
};

/** "Repeat this bill every month" in the composer's More options (#1225). Sales invoices only. */
export default function RepeatControl({
  checked,
  serialLines,
  day,
  until,
  untilMin,
  untilError,
  onCheckedChange,
  onDayChange,
  onUntilChange,
}: RepeatControlProps) {
  const on = checked && !serialLines;
  return (
    <div className="composer-repeat" data-testid="composer-repeat">
      <label className="inline-check composer-repeat__check" htmlFor="invoice-repeat">
        <input
          id="invoice-repeat"
          type="checkbox"
          checked={on}
          disabled={serialLines}
          aria-describedby="invoice-repeat-hint"
          onChange={(event) => onCheckedChange(event.target.checked)}
        />
        {REPEAT_LABEL}
      </label>
      <small id="invoice-repeat-hint" className="field-hint composer-repeat__hint">
        {serialLines ? REPEAT_SERIAL_HINT : REPEAT_HINT}
      </small>

      {on ? (
        <div className="field-grid composer-repeat__fields">
          <div className="field">
            <label htmlFor="invoice-repeat-day">Repeat on</label>
            <select
              id="invoice-repeat-day"
              className="select"
              value={day}
              onChange={(event) => onDayChange(Number(event.target.value))}
            >
              {repeatDayOptions().map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="invoice-repeat-until">Stop after (optional)</label>
            <input
              id="invoice-repeat-until"
              className="input"
              type="date"
              value={until}
              min={untilMin || undefined}
              aria-invalid={untilError ? true : undefined}
              aria-describedby={untilError ? 'invoice-repeat-until-hint invoice-repeat-until-error' : 'invoice-repeat-until-hint'}
              onChange={(event) => onUntilChange(event.target.value)}
            />
            <small id="invoice-repeat-until-hint" className="field-hint">{REPEAT_UNTIL_HINT}</small>
            {untilError ? (
              <p id="invoice-repeat-until-error" className="field-error field-error--block" role="alert" style={{ margin: 0 }}>
                {untilError}
              </p>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
