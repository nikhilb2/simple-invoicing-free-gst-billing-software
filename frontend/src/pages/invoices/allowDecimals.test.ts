import { describe, expect, it } from 'vitest';
import type { Product } from '../../types/api';
import { allowDecimalsPayload, canEditProducts } from './allowDecimals';

const product: Product = {
  id: 7,
  sku: 'RICE',
  name: 'Rice',
  description: null,
  hsn_sac: '1006',
  price: 450,
  purchase_price: 300,
  reorder_level: 5,
  gst_rate: 5,
  unit: 'Kg',
  allow_decimal: false,
  maintain_inventory: true,
  track_serials: false,
  is_producable: false,
  production_cost: null,
  created_at: null,
};

describe('allowDecimalsPayload', () => {
  it('turns decimals on and sends every other field back as it was', () => {
    expect(allowDecimalsPayload(product)).toEqual({
      sku: 'RICE',
      name: 'Rice',
      description: '',
      hsn_sac: '1006',
      price: 450,
      purchase_price: 300,
      reorder_level: 5,
      gst_rate: 5,
      unit: 'Kg',
      allow_decimal: true,
      maintain_inventory: true,
      is_producable: false,
      production_cost: null,
      track_serials: false,
    });
  });
});

describe('canEditProducts', () => {
  it('is admin and manager only', () => {
    expect(canEditProducts('admin')).toBe(true);
    expect(canEditProducts('manager')).toBe(true);
    expect(canEditProducts('staff')).toBe(false);
    expect(canEditProducts(null)).toBe(false);
  });
});
