export const serialQueryKeys = {
  all: ['serials'] as const,
  available: (productId: number, search: string, page: number) =>
    ['serials', 'available', productId, search, page] as const,
  /** Every unit of a product, whatever its status: the credit note form's serial list (#1603). */
  allUnits: (productId: number) => ['serials', 'all-units', productId] as const,
  /** The same, with voided units: the supplier credit note's list, where a sent-back unit is voided (#1608). Sits under `allUnits`, so invalidating that reads both again. */
  allUnitsWithVoid: (productId: number) => ['serials', 'all-units', productId, 'with-void'] as const,
};
