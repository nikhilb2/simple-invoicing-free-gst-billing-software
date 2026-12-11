/**
 * Which starting years the New Financial Year box may add (#1689).
 *
 * A financial year cannot be renamed or deleted once added, so the box only
 * accepts a year that fits next to the years the company already has: the
 * year right after the latest one, or the year right before the earliest
 * one. A typo such as 2072 or 2062 is then refused instead of becoming a
 * permanent entry in the year list, and no gap is left between years.
 * Older years can still be added one by one, going back.
 *
 * A company with no year yet may add last year, this year or next year,
 * by today's date (an April-to-March year).
 */

export function fyLabel(startYear: number): string {
  return `${startYear}-${String(startYear + 1).slice(-2)}`;
}

/** "1 Apr 2027 – 31 Mar 2028" for a starting year. */
export function fyDateRangeText(startYear: number): string {
  return `1 Apr ${startYear} – 31 Mar ${startYear + 1}`;
}

/** The starting years that may be added, earliest first. */
export function allowedNewFyStartYears(existingStartYears: number[], today: Date): number[] {
  if (existingStartYears.length === 0) {
    const currentStartYear = today.getMonth() >= 3 ? today.getFullYear() : today.getFullYear() - 1;
    return [currentStartYear - 1, currentStartYear, currentStartYear + 1];
  }
  const earliest = Math.min(...existingStartYears);
  const latest = Math.max(...existingStartYears);
  return [earliest - 1, latest + 1];
}

export type NewFyYearCheck = { ok: true; startYear: number } | { ok: false; error: string };

/**
 * Check what was typed in the starting-year field. An existing year is
 * reported first, before the fits-next-to rule.
 */
export function checkNewFyStartYear(
  input: string,
  existingStartYears: number[],
  today: Date,
): NewFyYearCheck {
  const trimmed = input.trim();
  if (!/^\d{4}$/.test(trimmed)) {
    return { ok: false, error: 'Enter a 4-digit starting year, like 2027.' };
  }
  const startYear = Number(trimmed);
  if (existingStartYears.includes(startYear)) {
    return { ok: false, error: `Financial year ${fyLabel(startYear)} already exists.` };
  }
  const allowed = allowedNewFyStartYears(existingStartYears, today);
  if (!allowed.includes(startYear)) {
    if (existingStartYears.length === 0) {
      const labels = allowed.map(fyLabel);
      return {
        ok: false,
        error: `Only ${labels[0]}, ${labels[1]} or ${labels[2]} can be added. A new year must be last year, this year or next year.`,
      };
    }
    return {
      ok: false,
      error:
        `Only ${fyLabel(allowed[0])} or ${fyLabel(allowed[1])} can be added. ` +
        'A new year goes right after your last year or right before your first.',
    };
  }
  return { ok: true, startYear };
}
