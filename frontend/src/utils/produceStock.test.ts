import { describe, expect, it } from 'vitest';
import type { BOMComponent } from '../types/api';
import {
  analyseProduceStock,
  formatPartQuantity,
  maxLineText,
  serialSentence,
  shortByText,
  shortageSentence,
} from './produceStock';

function part(id: number, name: string, perUnit: number, stock: number, extra: Partial<BOMComponent> = {}): BOMComponent {
  return {
    id,
    product_id: 1,
    component_product_id: id + 100,
    quantity_required: perUnit,
    created_at: null,
    component_sku: name.toUpperCase(),
    component_name: name,
    component_price: 1,
    component_unit: 'Pieces',
    component_allow_decimal: false,
    component_stock: stock,
    component_maintain_inventory: true,
    ...extra,
  };
}

const chair = [part(1, 'Seat', 1, 3), part(2, 'Wheels', 5, 20)];

describe('formatPartQuantity', () => {
  it('prints whole numbers without decimals and strips trailing zeros', () => {
    expect(formatPartQuantity(100)).toBe('100');
    expect(formatPartQuantity(2.5)).toBe('2.5');
    expect(formatPartQuantity(0.1 * 3)).toBe('0.3');
    expect(formatPartQuantity(1.23456)).toBe('1.235');
  });
});

describe('analyseProduceStock', () => {
  it('computes needed, stock, shortfall and the most that can be made', () => {
    const a = analyseProduceStock(chair, 100, false);
    expect(a.parts.map((p) => [p.needed, p.stock, p.shortBy])).toEqual([[100, 3, 97], [500, 20, 480]]);
    expect(a.maxUnits).toBe(3);
    expect(a.limiting?.part.component_name).toBe('Seat');
    expect(shortByText(a.parts[0])).toBe('Short by 97 Pieces');
    expect(shortByText(a.parts[1])).toBe('Short by 480 Pieces');
  });

  it('has no shortfall when the stock covers the run, even exactly', () => {
    expect(analyseProduceStock(chair, 2, false).firstShort).toBeNull();
    expect(analyseProduceStock(chair, 3, false).firstShort).toBeNull();
    expect(analyseProduceStock(chair, 4, false).firstShort?.part.component_name).toBe('Seat');
  });

  it('blocks Produce (firstShort set) exactly while the run is short, and clears once the quantity fits', () => {
    expect(analyseProduceStock(chair, 100, false).firstShort).not.toBeNull();
    expect(analyseProduceStock(chair, analyseProduceStock(chair, 100, false).maxUnits, false).firstShort).toBeNull();
  });

  it('shows per-unit amounts and no shortfall when no quantity is typed', () => {
    const a = analyseProduceStock(chair, 0, false);
    expect(a.parts.map((p) => p.needed)).toEqual([1, 5]);
    expect(a.firstShort).toBeNull();
  });

  it('rounds the maximum down, to 3 decimals only when the product allows decimals', () => {
    const parts = [part(1, 'Cloth', 1.5, 10, { component_allow_decimal: true })];
    expect(analyseProduceStock(parts, 1, false).maxUnits).toBe(6);
    expect(analyseProduceStock(parts, 1, true).maxUnits).toBe(6.666);
  });

  it('ignores parts that do not keep stock', () => {
    const parts = [part(1, 'Labour', 1, 0, { component_maintain_inventory: false }), part(2, 'Seat', 1, 3)];
    const a = analyseProduceStock(parts, 3, false);
    expect(a.firstShort).toBeNull();
    expect(a.maxUnits).toBe(3);
  });
});

describe('texts', () => {
  it('says how many can be made and which part runs out first', () => {
    const a = analyseProduceStock(chair, 100, false);
    expect(maxLineText(a, 'Office Chair')).toBe(
      'You can make up to 3 Office Chairs with the stock you have (Seat runs out first).',
    );
    expect(maxLineText(analyseProduceStock([part(1, 'Seat', 1, 1)], 1, false), 'Office Chair')).toBe(
      'You can make up to 1 Office Chair with the stock you have (Seat runs out first).',
    );
  });

  it('names the part that is out when nothing can be made', () => {
    const a = analyseProduceStock([part(1, 'Seat', 1, 0), part(2, 'Wheels', 5, 20)], 1, false);
    expect(maxLineText(a, 'Office Chair')).toBe("You can't make any Office Chairs right now. Seat is out of stock.");
    expect(shortageSentence(a)).toBe('Not enough Seat. Add 1 Seat to stock to make any.');
  });

  it('writes the strip sentence for the first short part', () => {
    expect(shortageSentence(analyseProduceStock(chair, 100, false))).toBe(
      'Not enough Seat. Add 97 Seat to stock, or produce 3 or fewer.',
    );
    expect(shortageSentence(analyseProduceStock(chair, 2, false))).toBeNull();
  });

  it('names the part that is out, not just the first one that is short', () => {
    const a = analyseProduceStock([part(1, 'Seat', 1, 5), part(2, 'Wheels', 5, 0)], 100, false);
    expect(shortageSentence(a)).toBe('Not enough Wheels. Add 5 Wheels to stock to make any.');
  });

  it('uses singular Piece only when shortBy is exactly 1 and unit is Pieces', () => {
    const onePiece = analyseProduceStock([part(1, 'Cover Board', 1, 2)], 3, false);
    expect(shortByText(onePiece.parts[0])).toBe('Short by 1 Piece');

    const twoPieces = analyseProduceStock([part(1, 'Cover Board', 1, 2)], 4, false);
    expect(shortByText(twoPieces.parts[0])).toBe('Short by 2 Pieces');

    const oneKg = analyseProduceStock([part(1, 'Paper', 1, 2, { component_unit: 'Kg' })], 3, false);
    expect(shortByText(oneKg.parts[0])).toBe('Short by 1 Kg');

    const fractionalPieces = analyseProduceStock([part(1, 'Sheet', 1.5, 0)], 1, true);
    expect(shortByText(fractionalPieces.parts[0])).toBe('Short by 1.5 Pieces');
  });
});

describe('serial numbers', () => {
  const serial = { component_track_serials: true };

  it('names the first serial-numbered part, at any quantity', () => {
    const bom = [part(1, 'Seat', 1, 3), part(2, 'Board', 1, 9, serial), part(3, 'Chip', 1, 9, serial)];
    for (const qty of [0, 1, 100]) {
      const a = analyseProduceStock(bom, qty, false);
      expect(maxLineText(a, 'Office Chair')).toBeNull();
      expect(serialSentence(a, 'Office Chair')).toBe(
        "Board has serial numbers, so it can't be used up in production yet. Remove it from the recipe of Office Chair.",
      );
    }
  });

  it('a serial-numbered product is blocked even with no serial-numbered part', () => {
    const a = analyseProduceStock(chair, 1, false, true);
    expect(maxLineText(a, 'Office Chair')).toBeNull();
    expect(serialSentence(a, 'Office Chair')).toContain("Office Chair has serial numbers, so it can't be produced here yet.");
  });

  it('leaves a recipe without serial numbers alone', () => {
    const a = analyseProduceStock(chair, 1, false);
    expect(a.serialBlock).toBeNull();
    expect(serialSentence(a, 'Office Chair')).toBeNull();
  });
});
