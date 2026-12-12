import api from '../api/client';
import type { CompanyProfile } from '../types/api';

/**
 * The active company, or the 409 that says there is none. One definition for
 * the route guards, the sidebar, the Get-started card and the sales-person
 * report, which share this key: whichever of them refetches, it fetches the
 * same way.
 */
export const COMPANY_SETUP_QUERY_KEY = ['company-setup-required'] as const;

/**
 * GET /company/. An answer that is not a profile object (a proxy's HTML page
 * served with 200) is a failure, not "no company": thrown, React Query keeps the
 * profile it already holds instead of replacing it (#1733).
 */
export async function fetchCompanySetup({ signal }: { signal?: AbortSignal } = {}): Promise<CompanyProfile> {
  const response = await api.get<CompanyProfile>('/company/', { signal });
  const data: unknown = response.data;
  if (data === null || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('The company profile answer was not a profile');
  }
  return data as CompanyProfile;
}

export const companySetupQuery = {
  queryKey: COMPANY_SETUP_QUERY_KEY,
  queryFn: fetchCompanySetup,
  retry: false,
} as const;
