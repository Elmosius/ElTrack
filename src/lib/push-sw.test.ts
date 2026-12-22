import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';

const source = readFileSync(new URL('../../public/push-sw.js', import.meta.url), 'utf8');

function loadWorker() {
  const listeners = new Map<string, (event: any) => void>();
  const showNotification = vi.fn().mockResolvedValue(undefined);
  const openWindow = vi.fn().mockResolvedValue(undefined);
  const worker = {
    location: { origin: 'https://eltrack.example' },
    addEventListener: (type: string, listener: (event: any) => void) => listeners.set(type, listener),
    skipWaiting: vi.fn().mockResolvedValue(undefined),
    clients: {
      claim: vi.fn().mockResolvedValue(undefined),
      matchAll: vi.fn().mockResolvedValue([]),
      openWindow,
    },
    registration: { showNotification },
  };
  runInNewContext(source, { self: worker, URL });
  return { listeners, showNotification, openWindow };
}

describe('push service worker payload handling', () => {
  it('shows valid payload and ignores a nested external URL override', async () => {
    const { listeners, showNotification } = loadWorker();
    let waited: Promise<void> | undefined;
    listeners.get('push')?.({
      data: { json: () => ({ title: 'Reminder', body: 'Check payment', url: '/langganan?tab=due', data: { url: 'https://evil.example' } }) },
      waitUntil: (promise: Promise<void>) => { waited = promise; },
    });
    await waited;

    expect(showNotification).toHaveBeenCalledWith('Reminder', expect.objectContaining({
      body: 'Check payment',
      data: { url: '/langganan?tab=due' },
    }));
  });

  it('uses safe defaults for malformed or non-object payloads', async () => {
    const { listeners, showNotification } = loadWorker();
    let waited: Promise<void> | undefined;
    listeners.get('push')?.({
      data: { json: () => { throw new SyntaxError('invalid JSON'); } },
      waitUntil: (promise: Promise<void>) => { waited = promise; },
    });
    await waited;

    expect(showNotification).toHaveBeenCalledWith('Reminder Langganan', expect.objectContaining({
      body: 'Ada langganan yang perlu dicek.',
      data: { url: '/langganan' },
    }));
  });

  it('routes notification clicks to the same-origin fallback', async () => {
    const { listeners, openWindow } = loadWorker();
    let waited: Promise<void> | undefined;
    listeners.get('notificationclick')?.({
      notification: { close: vi.fn(), data: { url: 'https://evil.example/steal' } },
      waitUntil: (promise: Promise<void>) => { waited = promise; },
    });
    await waited;

    expect(openWindow).toHaveBeenCalledWith('https://eltrack.example/langganan');
  });
});
