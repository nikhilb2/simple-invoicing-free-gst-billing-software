import { Link } from 'react-router-dom';
import {
  formatPartQuantity,
  maxLineText,
  serialSentence,
  shortByText,
  shortageSentence,
  type ProduceStock,
} from '../utils/produceStock';

type RequirementsProps = {
  analysis: ProduceStock;
  productName: string;
  /** Quantity typed; with none, "Needed" shows the per-unit amount. */
  quantity: number;
};

/** Part | Needed | In stock, a "Short by" line under each short part, and the most the stock allows. */
export function ProduceRequirements({ analysis, productName, quantity }: RequirementsProps) {
  const maxLine = maxLineText(analysis, productName);
  return (
    <>
      <div className="table-list produce-parts">
        <div className="table-row produce-part produce-part--head" aria-hidden="true">
          <span>Part</span>
          <span>{quantity > 0 ? 'Needed' : 'Per unit'}</span>
          <span>In stock</span>
        </div>
        {analysis.parts.map((p) => (
          <div key={p.part.id} className="table-row produce-part">
            <div className="table-row__meta">
              <strong>{p.part.component_name}</strong>
              <span className="table-subtext">{p.part.component_sku}</span>
            </div>
            <span className="produce-part__figure">
              <strong>{formatPartQuantity(p.needed)}</strong>
              <span className="table-subtext">{p.part.component_unit}</span>
            </span>
            <span className={`produce-part__figure${p.shortBy > 0 ? ' produce-part__figure--short' : ''}`}>
              <strong>{p.tracked ? formatPartQuantity(p.stock) : '—'}</strong>
              <span className="table-subtext">{p.part.component_unit}</span>
            </span>
            {p.part.component_track_serials || p.shortBy > 0 ? (
              <span className="field-error field-error--block produce-part__short" role="alert">
                {p.part.component_track_serials ? 'Has serial numbers' : shortByText(p)}
              </span>
            ) : null}
          </div>
        ))}
      </div>
      {maxLine ? <p className="produce-max">{maxLine}</p> : null}
    </>
  );
}

type ShortfallProps = {
  analysis: ProduceStock;
  productName: string;
  onSetQuantity: (quantity: number) => void;
};

/** The reason above a disabled Produce button, with the ways out. Nothing when the run fits. */
export function ProduceShortfall({ analysis, productName, onSetQuantity }: ShortfallProps) {
  const serial = serialSentence(analysis, productName);
  if (serial) {
    return (
      <div className="form-error produce-shortfall" role="alert">
        <p className="produce-shortfall__text">{serial}</p>
        <div className="produce-shortfall__actions">
          <Link to="/catalogue" className="button button--ghost button--small">
            Open Products &amp; Stock
          </Link>
        </div>
      </div>
    );
  }
  const sentence = shortageSentence(analysis);
  if (!sentence) return null;
  return (
    <div className="form-error produce-shortfall" role="alert">
      <p className="produce-shortfall__text">{sentence}</p>
      <div className="produce-shortfall__actions">
        {analysis.maxUnits >= 1 ? (
          <button
            type="button"
            className="button button--ghost button--small"
            onClick={() => onSetQuantity(analysis.maxUnits)}
          >
            Set quantity to {formatPartQuantity(analysis.maxUnits)}
          </button>
        ) : null}
        <Link to="/catalogue" className="button button--ghost button--small">
          Add stock in Products &amp; Stock
        </Link>
      </div>
    </div>
  );
}
