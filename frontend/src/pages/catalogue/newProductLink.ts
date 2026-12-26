/** Value of `?new=` that opens Add a product ready for a made-in-house item. */
export const NEW_MADE_IN_HOUSE_PARAM = 'made-in-house';

/** Whether the catalogue URL asks to open Add a product for a made-in-house item. */
export function wantsNewMadeInHouse(searchParams: URLSearchParams): boolean {
  return searchParams.get('new') === NEW_MADE_IN_HOUSE_PARAM;
}
