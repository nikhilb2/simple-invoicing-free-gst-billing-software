import type { PdfPaper } from '../types/api';

export const PAPER_LABELS: Record<PdfPaper, string> = {
  a4: 'A4',
  a5: 'A5',
  thermal80: '80 mm roll',
  thermal58: '58 mm roll',
};

export const REPORT_PAPERS: PdfPaper[] = ['a4', 'a5'];

/** The paper a picker starts on: the company default, but A4 for a report when that default is thermal. */
export const initialPaper = (def: PdfPaper | undefined, report = false): PdfPaper =>
  !def || (report && def.startsWith('thermal')) ? 'a4' : def;

/** The paper size as the browser's print window names it: "A4", "80 mm". */
const PRINT_SIZE: Record<PdfPaper, string> = { a4: 'A4', a5: 'A5', thermal80: '80 mm', thermal58: '58 mm' };

export const isRollPaper = (paper: PdfPaper): boolean => paper.startsWith('thermal');

export const printSizeName = (paper: PdfPaper): string => PRINT_SIZE[paper];

/**
 * The one-line reminder under the paper line. A4 needs none, since the print window
 * already starts on it. `short` is the phone form, which has to fit 390px on one line.
 */
export function printHint(paper: PdfPaper, short = false): string | null {
  if (paper === 'a4') return null;
  const size = PRINT_SIZE[paper];
  if (short) {
    return isRollPaper(paper)
      ? `In print window: roll printer, ${size}, Margins None.`
      : `In print window: Paper size ${size}, Margins None.`;
  }
  return isRollPaper(paper)
    ? `In the print window, pick your roll printer, set Paper size to ${size} and Margins to None.`
    : `In the print window, set Paper size to ${size} and Margins to None.`;
}
