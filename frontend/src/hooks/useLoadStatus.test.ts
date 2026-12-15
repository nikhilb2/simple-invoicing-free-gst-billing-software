import { AxiosError, type AxiosResponse } from 'axios';
import { describe, expect, it } from 'vitest';
import { loadFailureReason } from './useLoadStatus';

const answered = (status: number, data: unknown) =>
  new AxiosError('Request failed', 'ERR_BAD_REQUEST', undefined, undefined, { status, data } as AxiosResponse);

describe('loadFailureReason', () => {
  it('is null when nothing answered, so the message says to check the internet', () => {
    expect(loadFailureReason(new AxiosError('Network Error', 'ERR_NETWORK'))).toBeNull();
    expect(loadFailureReason(new AxiosError('timeout of 10000ms exceeded', 'ECONNABORTED'))).toBeNull();
  });

  it("is the server's own text when it answered with an error", () => {
    expect(loadFailureReason(answered(403, { detail: 'You do not have permission to view this.' }))).toBe(
      'You do not have permission to view this.',
    );
  });

  it('is null when the answer says nothing readable (a proxy page) or the error is not a request', () => {
    expect(loadFailureReason(answered(502, '<html>Bad gateway</html>'))).toBeNull();
    expect(loadFailureReason(new TypeError("Cannot read properties of undefined (reading 'items')"))).toBeNull();
  });
});
