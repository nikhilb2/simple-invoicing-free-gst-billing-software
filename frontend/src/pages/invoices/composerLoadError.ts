/**
 * Whether a failed composer data load should show the error toast.
 *
 * Only a failed first load does. When the composer already holds its data, a
 * failed background refetch keeps that data and shows nothing: the user stays
 * on the form with everything typed, and a red "Unable to load invoice data"
 * over a working form only scares them (#1733, Naina's "no toast").
 */
export function showsComposerLoadError(error: unknown, hasData: boolean): boolean {
  return Boolean(error) && !hasData;
}
