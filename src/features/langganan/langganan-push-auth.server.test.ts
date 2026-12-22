import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  createServerFn: vi.fn((_options: { method: string }) => {
    let validator = (data: unknown) => data;
    const builder = {
      validator(schema: { parse: (data: unknown) => unknown }) {
        validator = (data) => schema.parse(data);
        return builder;
      },
      handler(handler: (options: { data: unknown }) => unknown) {
        return async (options: { data: unknown }) =>
          handler({ data: validator(options.data) });
      },
    };
    return builder;
  }),
  deletePushSubscription: vi.fn(),
  isPushSubscriptionActive: vi.fn(),
  requireSessionUserId: vi.fn(),
  savePushSubscription: vi.fn(),
}));

vi.mock('@tanstack/react-start', () => ({
  createServerFn: mocks.createServerFn,
}));

vi.mock('#/lib/auth/session', () => ({
  requireSessionUserId: mocks.requireSessionUserId,
}));

vi.mock('./langganan.server', () => ({
  createLangganan: vi.fn(),
  deleteLangganan: vi.fn(),
  deleteLanggananPushSubscription: mocks.deletePushSubscription,
  getLanggananPageData: vi.fn(),
  isLanggananPushSubscriptionActive: mocks.isPushSubscriptionActive,
  payLangganan: vi.fn(),
  saveLanggananPushSubscription: mocks.savePushSubscription,
  setLanggananStatus: vi.fn(),
  updateLangganan: vi.fn(),
}));

import {
  checkLanggananPushSubscription,
  deleteLanggananPushSubscriptionByEndpoint,
  postLanggananPushSubscription,
} from './langganan.functions';

const subscription = {
  endpoint: 'https://fcm.googleapis.com/fcm/send/dummy-token',
  keys: { p256dh: 'dummy-public-key', auth: 'dummy-auth-key' },
};

describe('langganan push function authentication', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('requires authentication before checking this device', async () => {
    mocks.requireSessionUserId.mockRejectedValue(new Error('Unauthorized'));

    await expect(checkLanggananPushSubscription({
      data: { endpoint: subscription.endpoint },
    })).rejects.toThrow('Unauthorized');
    expect(mocks.isPushSubscriptionActive).not.toHaveBeenCalled();
  });

  it('checks the endpoint for the session user without writing a subscription', async () => {
    mocks.requireSessionUserId.mockResolvedValue('active-user-2');
    mocks.isPushSubscriptionActive.mockResolvedValue(false);

    await expect(checkLanggananPushSubscription({
      data: { endpoint: subscription.endpoint },
    })).resolves.toBe(false);
    expect(mocks.isPushSubscriptionActive).toHaveBeenCalledWith(
      'active-user-2', subscription.endpoint,
    );
    expect(mocks.savePushSubscription).not.toHaveBeenCalled();
  });

  it('rejects unauthenticated subscription writes before calling the service', async () => {
    mocks.requireSessionUserId.mockRejectedValue(new Error('Unauthorized'));

    await expect(
      postLanggananPushSubscription({ data: subscription }),
    ).rejects.toThrow('Unauthorized');

    expect(mocks.savePushSubscription).not.toHaveBeenCalled();
  });

  it('rejects unauthenticated subscription deletes before calling the service', async () => {
    mocks.requireSessionUserId.mockRejectedValue(new Error('Unauthorized'));

    await expect(
      deleteLanggananPushSubscriptionByEndpoint({
        data: { endpoint: subscription.endpoint },
      }),
    ).rejects.toThrow('Unauthorized');

    expect(mocks.deletePushSubscription).not.toHaveBeenCalled();
  });

  it('passes the current user to both write paths', async () => {
    mocks.requireSessionUserId.mockResolvedValue('active-user-1');
    mocks.savePushSubscription.mockResolvedValue({ id: 'subscription-1', active: true });
    mocks.deletePushSubscription.mockResolvedValue({ endpoint: subscription.endpoint, active: false });

    await postLanggananPushSubscription({ data: subscription });
    await deleteLanggananPushSubscriptionByEndpoint({
      data: { endpoint: subscription.endpoint },
    });

    expect(mocks.savePushSubscription).toHaveBeenCalledWith('active-user-1', subscription);
    expect(mocks.deletePushSubscription).toHaveBeenCalledWith('active-user-1', {
      endpoint: subscription.endpoint,
    });
  });
});
