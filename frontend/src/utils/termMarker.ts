/**
 * One typed list marker off the start of a saved term (#1320).
 *
 * Terms are serial-numbered by the app, and owners type their own marker the
 * way they write it on paper ("1. Goods once sold…"), so a bill used to print
 * "1. 1. Goods once sold…". This is the Settings half: the saved-terms list
 * shows what the bill prints, by dropping one typed marker from the start of
 * the term — the same rule as the PDF half in
 * backend/src/services/pdf_templates/builders.py (`_TYPED_MARKER`).
 *
 * The character class spells out the digits as `[0-9\u0966-\u096f]` (ASCII and
 * Devanagari) instead of JavaScript's `\d`, which matches ASCII only and would
 * skip a Devanagari "१.". A marker counts only when a space or tab follows it,
 * so "1.5 kg free" or "-5% off" stays as typed.
 */
const TYPED_MARKER =
  /^(?:\(?(?:[0-9\u0966-\u096f]{1,3}|[ivx]{1,4})\)|(?:[0-9\u0966-\u096f]{1,3}|[ivx]{1,4})[.)]|[-\u2022*\u2013])[ \t]+/;

export function stripTermMarker(content: string): string {
  return content.replace(TYPED_MARKER, '');
}
