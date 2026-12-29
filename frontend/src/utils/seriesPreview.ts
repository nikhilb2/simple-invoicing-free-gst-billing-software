import type { InvoiceSeries, InvoiceSeriesUpdate } from '../types/api';

export function buildSeriesPreview(
  series: InvoiceSeriesUpdate,
  nextSequence: number,
  fyLabel?: string | null,
  now: Date = new Date(),
  fyStartYear?: number | null,
): string {
  const sep = series.separator ?? '-';
  const seq = String(nextSequence).padStart(series.pad_digits, '0');
  const prefix = series.prefix.trim().toUpperCase();
  const suffix = series.suffix.trim().toUpperCase();
  if (!series.include_year) {
    return `${prefix}${sep}${seq}${suffix}`;
  }
  // Real numbers take the document's date, which is normally today's local date.
  let yearPart: string;
  if (series.year_format === 'FY') {
    yearPart = fyLabel ?? 'FY';
  } else if (series.year_format === 'MM-YYYY') {
    yearPart = `${String(now.getMonth() + 1).padStart(2, '0')}${sep}${now.getFullYear()}`;
  } else {
    // Counters are per financial year, so the year is the one the FY starts in
    // (calendar year when there is no FY). MM-YYYY above keeps the calendar year.
    yearPart = `${fyStartYear ?? now.getFullYear()}`;
  }
  return `${prefix}${sep}${yearPart}${sep}${seq}${suffix}`;
}

export const MAX_NEXT_SEQUENCE = 999_999_999;

/** Keep editable empty text, but stop whole-number input at the API's limit. */
export function clampNextSequenceInput(raw: string): string {
  return /^\d+$/.test(raw.trim()) && Number(raw) > MAX_NEXT_SEQUENCE
    ? String(MAX_NEXT_SEQUENCE)
    : raw;
}

/**
 * The "Next number" box as typed: a whole number within the API range, or `null` while
 * it is blank or holds anything else. The box keeps the raw text, so clearing
 * it leaves it empty instead of snapping back to 1 (#922).
 */
export function parseNextSequenceInput(raw: string): number | null {
  const text = raw.trim();
  if (!/^\d+$/.test(text)) return null;
  const value = Number(text);
  return value >= 1 && value <= MAX_NEXT_SEQUENCE ? value : null;
}

export const EMPTY_PREFIX_ERROR = 'Enter a prefix, such as INV.';

/** Mirror the API's format-change check; counter-only edits remain allowed. */
export function gstr1SeriesFormatError(
  draft: InvoiceSeriesUpdate,
  saved: InvoiceSeries,
  savedGstin: string,
  fyLabel?: string | null,
  now: Date = new Date(),
  fyStartYear?: number | null,
): string | null {
  if (!savedGstin.trim() || !['sales', 'credit_note', 'delivery_challan'].includes(saved.voucher_type)) return null;
  const formatChanged = draft.prefix.trim().toUpperCase() !== saved.prefix
    || draft.suffix.trim().toUpperCase() !== saved.suffix
    || draft.include_year !== saved.include_year
    || draft.year_format !== saved.year_format
    || draft.separator !== saved.separator
    || draft.pad_digits !== saved.pad_digits;
  if (!formatChanged) return null;

  // The server reserves room for at least a four-digit counter, even when the
  // next number is shorter. Other financial years are still checked by the API.
  const longest = buildSeriesPreview(draft, Math.max(draft.next_sequence ?? 1, 9999), fyLabel, now, fyStartYear);
  if (longest.length > 16) return 'GSTR-1 numbers must be at most 16 characters.';
  if (!/^[A-Za-z0-9/-]+$/.test(longest)) return 'GSTR-1 numbers may only contain letters, digits, "-" and "/".';
  if (!/^[A-Za-z0-9]/.test(longest)) {
    return draft.prefix.trim() ? 'GSTR-1 numbers must start with a letter or digit.' : EMPTY_PREFIX_ERROR;
  }
  return null;
}

/**
 * The counter the next bill really gets. The API moves it past numbers already used
 * in this format (a new year that restarts at 1 with "Include year" off, #1687);
 * the stored counter alone would preview a number that is never issued.
 */
export function effectiveNextSequence(series: Pick<InvoiceSeries, 'next_sequence' | 'next_free_sequence'>): number {
  return series.next_free_sequence ?? series.next_sequence;
}

/**
 * Whether the draft prints its numbers with a different head or tail than the saved
 * series: prefix, suffix, separator, Include year or (with the year on) year format.
 * Padding is left out, because the API counts INV-004 and INV-0004 as the same number.
 */
type SavedNumberFormat = Pick<InvoiceSeries, 'prefix' | 'suffix' | 'separator' | 'include_year' | 'year_format'>;

export function seriesNumberFormatChanged(draft: InvoiceSeriesUpdate, saved: SavedNumberFormat): boolean {
  return draft.prefix.trim().toUpperCase() !== saved.prefix
    || draft.suffix.trim().toUpperCase() !== saved.suffix
    || draft.separator !== saved.separator
    || draft.include_year !== saved.include_year
    || (draft.include_year && draft.year_format !== saved.year_format);
}

/**
 * What the "Next number" box shows while the owner has not typed in it. The API's
 * next free number was worked out for the saved format, so while the draft's format
 * differs the box starts from the stored counter, which a Save keeps (#1694).
 */
export function untouchedNextSequence(
  draft: InvoiceSeriesUpdate,
  saved: SavedNumberFormat & Pick<InvoiceSeries, 'next_sequence' | 'next_free_sequence'>,
): number {
  return seriesNumberFormatChanged(draft, saved) ? saved.next_sequence : effectiveNextSequence(saved);
}

/**
 * The body of a series Save. The counter goes only when the owner changed the box;
 * left out, the API keeps the stored counter, so a new format starts at its own
 * next free number instead of the old format's (#1694).
 */
export function seriesSavePayload(draft: Required<InvoiceSeriesUpdate>, nextSequenceEdited: boolean): InvoiceSeriesUpdate {
  if (nextSequenceEdited) return draft;
  const format: InvoiceSeriesUpdate = { ...draft };
  delete format.next_sequence;
  return format;
}
