import type { Product, ProductCreate } from '../../types/api';

/**
 * The whole product as `PUT /api/products/{id}` wants it, with decimal quantities
 * switched on (#1243). Every other field goes back as it was, so the tap changes
 * nothing else. Serial numbers are left out: they only matter when tracking turns on.
 */
export function allowDecimalsPayload(product: Product): ProductCreate {
  return {
    sku: product.sku,
    name: product.name,
    description: product.description ?? '',
    hsn_sac: product.hsn_sac ?? '',
    price: product.price,
    purchase_price: product.purchase_price ?? 0,
    reorder_level: product.reorder_level ?? 0,
    gst_rate: product.gst_rate,
    unit: product.unit,
    allow_decimal: true,
    maintain_inventory: product.maintain_inventory,
    is_producable: product.is_producable,
    production_cost: product.production_cost,
    track_serials: product.track_serials,
  };
}

/** Admins and managers may change products (the server checks too). */
export function canEditProducts(role: string | null | undefined): boolean {
  return role === 'admin' || role === 'manager';
}
