import { beforeEach, describe, expect, it, vi } from 'vitest';

const analytics = vi.hoisted(() => ({
  identifyUser: vi.fn(),
}));
vi.mock('./analytics', () => analytics);

const api = vi.hoisted(() => ({ registerAccount: vi.fn() }));
vi.mock('../api/auth', () => api);

import { registerAndIdentify } from './signupIdentity';

const payload = { email: 'new@example.com', full_name: 'New Person' };

beforeEach(() => {
  vi.clearAllMocks();
});

describe('registerAndIdentify', () => {
  it('identifies by the submitted email once the API accepted the sign-up', async () => {
    api.registerAccount.mockResolvedValue({ detail: 'ok' });
    await expect(registerAndIdentify(payload)).resolves.toEqual({ detail: 'ok' });
    expect(analytics.identifyUser).toHaveBeenCalledExactlyOnceWith('new@example.com', { email: 'new@example.com' });
  });

  it('does not identify when the call fails or is rate limited', async () => {
    api.registerAccount.mockRejectedValue(new Error('429'));
    await expect(registerAndIdentify(payload)).rejects.toThrow('429');
    expect(analytics.identifyUser).not.toHaveBeenCalled();
  });
});
