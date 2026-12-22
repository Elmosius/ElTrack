// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  checkActive: vi.fn(),
  save: vi.fn(),
  remove: vi.fn(),
  invalidate: vi.fn(),
  registration: vi.fn(),
  toast: vi.fn(),
}));

vi.mock('#/features/langganan/langganan.functions', () => ({
  checkLanggananPushSubscription: mocks.checkActive,
  postLanggananPushSubscription: mocks.save,
  deleteLanggananPushSubscriptionByEndpoint: mocks.remove,
}));
vi.mock('@tanstack/react-router', () => ({ useRouter: () => ({ invalidate: mocks.invalidate }) }));
vi.mock('#/lib/push-service-worker', () => ({ getPushServiceWorkerRegistration: mocks.registration }));
vi.mock('../selia/toast', () => ({ toastManager: { add: mocks.toast } }));

import { LanggananPushNotificationCard } from './langganan-push-notification-card';

const endpoint = 'https://fcm.googleapis.com/fcm/send/dummy-token';
const vapidBytes = new Uint8Array([1, 2, 3]);

function createSubscription(subscriptionEndpoint = endpoint) {
  return {
    endpoint: subscriptionEndpoint,
    options: { applicationServerKey: vapidBytes.buffer },
    toJSON: () => ({
      endpoint: subscriptionEndpoint,
      expirationTime: null,
      keys: { p256dh: 'dummy-p256dh', auth: 'dummy-auth' },
    }),
    unsubscribe: vi.fn().mockResolvedValue(true),
  } as unknown as PushSubscription;
}

function setup(existingSubscription: PushSubscription | null) {
  const pushManager = {
    getSubscription: vi.fn().mockResolvedValue(existingSubscription),
    subscribe: vi.fn(),
  };
  mocks.registration.mockResolvedValue({ pushManager } as unknown as ServiceWorkerRegistration);
  Object.defineProperty(window, 'PushManager', { configurable: true, value: class {} });
  vi.stubGlobal('Notification', { permission: 'granted', requestPermission: vi.fn().mockResolvedValue('granted') });
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: {} });
  mocks.save.mockResolvedValue({ ok: true });
  mocks.checkActive.mockResolvedValue(true);
  mocks.remove.mockResolvedValue({ ok: true });
  return pushManager;
}

function renderCard() {
  return render(
    <LanggananPushNotificationCard
      initialState={{ status: 'inactive', activeSubscriptionCount: 2, vapidPublicKey: 'AQID' }}
    />,
  );
}

describe('LanggananPushNotificationCard subscription state', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => cleanup());

  it('marks the device active for its opted-in account without writing on mount', async () => {
    const subscription = createSubscription();
    setup(subscription);
    renderCard();

    expect(await screen.findByText('Aktif di 2 perangkat')).toBeTruthy();
    expect(mocks.checkActive).toHaveBeenCalledWith(expect.objectContaining({ data: { endpoint } }));
    expect(mocks.save).not.toHaveBeenCalled();
    expect(mocks.remove).not.toHaveBeenCalled();
  });

  it('does not transfer another account\'s opt-in until the current account activates it', async () => {
    setup(createSubscription());
    mocks.checkActive.mockResolvedValue(false);
    renderCard();

    await waitFor(() => expect(mocks.checkActive).toHaveBeenCalledWith(expect.objectContaining({ data: { endpoint } })));
    expect(await screen.findByText('Belum aktif di perangkat ini')).toBeTruthy();
    expect(mocks.save).not.toHaveBeenCalled();
    expect(Notification.requestPermission).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Aktifkan' }));
    await waitFor(() => expect(mocks.save).toHaveBeenCalledWith({
      data: expect.objectContaining({ endpoint }),
    }));
    expect(await screen.findByRole('button', { name: 'Nonaktifkan' })).toBeTruthy();
  });

  it('keeps the device inactive if checking ownership fails', async () => {
    setup(createSubscription());
    mocks.checkActive.mockRejectedValueOnce(new Error('check failed'));
    renderCard();

    const activate = screen.getByRole<HTMLButtonElement>('button', { name: 'Aktifkan' });
    await waitFor(() => expect(activate.disabled).toBe(false));
    expect(mocks.checkActive).toHaveBeenCalledOnce();
    expect(mocks.save).not.toHaveBeenCalled();
  });

  it('deactivates only the current browser subscription', async () => {
    const subscription = createSubscription();
    setup(subscription);
    renderCard();

    const deactivate = await screen.findByRole('button', { name: /nonaktifkan/i });
    fireEvent.click(deactivate);

    await waitFor(() => expect(mocks.remove).toHaveBeenCalledWith({ data: { endpoint } }));
    expect(subscription.unsubscribe).toHaveBeenCalledOnce();
    expect(await screen.findByText('Belum aktif di perangkat ini')).toBeTruthy();
  });

  it('renews a subscription with an old VAPID key only after the user activates notifications', async () => {
    const oldSubscription = createSubscription();
    (oldSubscription as unknown as { options: { applicationServerKey: ArrayBuffer } }).options = {
      applicationServerKey: new Uint8Array([9, 9, 9]).buffer,
    };
    const pushManager = setup(oldSubscription);
    const newSubscription = createSubscription();
    pushManager.subscribe.mockResolvedValue(newSubscription);
    renderCard();

    const activate = screen.getByRole<HTMLButtonElement>('button', { name: 'Aktifkan' });
    await waitFor(() => expect(activate.disabled).toBe(false));
    fireEvent.click(activate);

    await waitFor(() => expect(pushManager.subscribe).toHaveBeenCalledOnce());
    expect(oldSubscription.unsubscribe).toHaveBeenCalledOnce();
    expect(await screen.findByText('Aktif di 2 perangkat')).toBeTruthy();
  });
});
