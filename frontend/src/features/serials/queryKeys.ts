export const serialQueryKeys = {
  all: ['serials'] as const,
  available: (productId: number, search: string, page: number) =>
    ['serials', 'available', productId, search, page] as const,
  /** Every unit of a product, whatever its status: the credit note form's serial list (#1603). */
  allUnits: (productId: number) => ['serials', 'all-units', productId] as const,
};
