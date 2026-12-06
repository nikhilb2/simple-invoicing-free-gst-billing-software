import type { ApiErrorDetails } from '../api/client';

/** The error code the GSTR-1 exports refuse with when the company GSTIN is missing or unusable. */
export const COMPANY_GSTIN_ERROR_CODE = 'company_gstin';

/**
 * Where a failed GSTR-1 export shows: a company GSTIN problem in the callout with
 * its settings link (a toast has no room for one, and disappears), anything else
 * as a toast. Reads the code, never the text (#1103).
 */
export function downloadErrorDisplay(details: ApiErrorDetails): { companyGstin: string; toast: string } {
  return details.code === COMPANY_GSTIN_ERROR_CODE
    ? { companyGstin: details.message, toast: '' }
    : { companyGstin: '', toast: details.message };
}
