type PdfPrintFrame = { readonly contentWindow: Pick<Window, 'focus' | 'print'> | null };

let lastPrintOpenedTab = false;

/** True when the last Print could not use the embedded viewer and opened the PDF in a new tab. */
export const lastPrintOpenedNewTab = (): boolean => lastPrintOpenedTab;

/** Open the fetched PDF when the browser cannot print its embedded viewer. */
export function printPdf(frame: PdfPrintFrame | null, pdfUrl: string | null): void {
  if (!pdfUrl) return;
  lastPrintOpenedTab = false;

  try {
    const viewer = frame?.contentWindow;
    if (viewer && typeof viewer.print === 'function') {
      viewer.focus();
      viewer.print();
      return;
    }
  } catch {
    // Mobile PDF viewers can deny access to print, even for our own blob URL.
  }

  // Keep this synchronous with the click so the browser permits the new tab.
  lastPrintOpenedTab = true;
  window.open(pdfUrl, '_blank', 'noopener,noreferrer');
}
