import { exportInvoiceItemsXlsx, exportInvoicesCsv, type InvoiceExportFilters } from './api';
import { EXPORT_DONE, type ExportChoice } from '../../utils/exportPeriod';

type Deps = {
  csv: (filters: InvoiceExportFilters) => Promise<void>;
  xlsx: (filters: InvoiceExportFilters) => Promise<void>;
};

/** Runs the chosen download and returns the toast text. Throws when the download fails. */
export async function runExport(
  choice: ExportChoice,
  filters: InvoiceExportFilters,
  deps: Deps = { csv: exportInvoicesCsv, xlsx: exportInvoiceItemsXlsx },
): Promise<string> {
  await (choice === 'excel' ? deps.xlsx(filters) : deps.csv(filters));
  return EXPORT_DONE[choice];
}
