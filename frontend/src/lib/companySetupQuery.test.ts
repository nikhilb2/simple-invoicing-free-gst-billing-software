import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';

const get = vi.hoisted(() => vi.fn());
vi.mock('../api/client', () => ({ default: { get } }));

import { COMPANY_SETUP_QUERY_KEY, companyPageProfileQuery, companySetupQuery } from './companySetupQuery';
import { queryClient as appQueryClient } from './queryClient';

const companyRequired = Object.assign(new Error('Request failed with status code 409'), {
  isAxiosError: true,
  response: { status: 409, data: { detail: { code: 'company_required' } } },
});

/**
 * What the route guard leaves behind for a new user on shared hosting: its
 * first GET /company/ answered 409 company_required, so the query holds that
 * error and no data. The app's own defaults, so retryOnMount is React Query's.
 */
function clientAfterGuard409() {
  const client = new QueryClient({ defaultOptions: appQueryClient.getDefaultOptions() });
  const now = Date.now();
  client.getQueryCache().build(client, { queryKey: COMPANY_SETUP_QUERY_KEY }).setState({
    data: undefined,
    dataUpdatedAt: 0,
    error: companyRequired,
    errorUpdatedAt: now,
    status: 'error',
    fetchStatus: 'idle',
  });
  return client;
}

/** Mounts one more observer, as a page component calling useQuery would. */
function mountObserver(client: QueryClient, options: ReturnType<typeof companyPageProfileQuery> | typeof companySetupQuery) {
  const observer = new QueryObserver(client, options);
  const unsubscribe = observer.subscribe(() => {});
  return { result: observer.getCurrentResult(), unsubscribe };
}

afterEach(() => get.mockReset());

describe('the setup page for a user with no company (23 Dec setup-page loop)', () => {
  it('shows why a second plain observer loops: it refetches and puts the guard back to pending', () => {
    get.mockReturnValue(new Promise(() => {}));
    const client = clientAfterGuard409();
    const { unsubscribe } = mountObserver(client, companySetupQuery);
    // The guard reads this same query: pending is "Loading company profile...",
    // which unmounts the page, and the next 409 mounts it again.
    expect(client.getQueryState(COMPANY_SETUP_QUERY_KEY)?.status).toBe('pending');
    expect(get).toHaveBeenCalledTimes(1);
    unsubscribe();
  });

  it('leaves the 409 alone while the Company page has no company', () => {
    const client = clientAfterGuard409();
    const { result, unsubscribe } = mountObserver(client, companyPageProfileQuery(0));
    expect(get).not.toHaveBeenCalled();
    expect(client.getQueryState(COMPANY_SETUP_QUERY_KEY)?.status).toBe('error');
    expect(result.data).toBeUndefined();
    unsubscribe();
  });

  it('reads the shared profile once the page has a company', async () => {
    get.mockResolvedValue({ data: { id: 7, name: 'Sharma General Store' } });
    const client = new QueryClient({ defaultOptions: appQueryClient.getDefaultOptions() });
    const { unsubscribe } = mountObserver(client, companyPageProfileQuery(7));
    await vi.waitFor(() => expect(client.getQueryData(COMPANY_SETUP_QUERY_KEY)).toEqual({ id: 7, name: 'Sharma General Store' }));
    expect(get).toHaveBeenCalledWith('/company/', expect.anything());
    unsubscribe();
  });
});
