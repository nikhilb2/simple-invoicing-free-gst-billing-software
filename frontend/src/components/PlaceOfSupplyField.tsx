import { placeOfSupplyOptions } from '../utils/gstStates';

type Props = {
  id: string;
  value: string;
  onChange: (code: string) => void;
  warning?: string | null;
  /** A line under the select, such as where the value came from. */
  hint?: string | null;
};

/** The state a sale is made in, which decides IGST or CGST + SGST. */
export default function PlaceOfSupplyField({ id, value, onChange, warning, hint }: Props) {
  const hintId = `${id}-hint`;
  return (
    <div className="field">
      <label htmlFor={id}>Place of supply</label>
      <select
        id={id}
        className="select"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-describedby={hint ? hintId : undefined}
      >
        {value === '' ? <option value="">Choose a state</option> : null}
        {placeOfSupplyOptions(value).map((state) => (
          <option key={state.code} value={state.code}>
            {state.code} – {state.name}
          </option>
        ))}
      </select>
      {hint ? <p id={hintId} className="field-hint">{hint}</p> : null}
      {warning ? <p className="field-warning" role="alert">{warning}</p> : null}
    </div>
  );
}
