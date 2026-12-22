// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type FakeWorker = ServiceWorker & { setState: (state: ServiceWorkerState) => void };
type FakeRegistration = ServiceWorkerRegistration & { unregister: ReturnType<typeof vi.fn> };

function createWorker(path: string, initialState: ServiceWorkerState = 'activated') {
  const worker = new EventTarget() as FakeWorker;
  let state = initialState;
  Object.defineProperties(worker, {
    scriptURL: { get: () => `${location.origin}${path}` },
    state: { get: () => state },
  });
  worker.setState = (nextState) => {
    state = nextState;
    worker.dispatchEvent(new Event('statechange'));
  };
  return worker;
}

function createRegistration(
  path: string,
  options: {
    scope?: string;
    active?: ServiceWorker | null;
    waiting?: ServiceWorker | null;
    installing?: ServiceWorker | null;
  } = {},
) {
  return {
    scope: options.scope ?? `${location.origin}/`,
    active: options.active ?? createWorker(path),
    waiting: options.waiting ?? null,
    installing: options.installing ?? null,
    unregister: vi.fn(),
  } as FakeRegistration;
}

function installServiceWorkerContainer(overrides: {
  getRegistrations?: ReturnType<typeof vi.fn>;
  register?: ReturnType<typeof vi.fn>;
}) {
  const serviceWorker = {
    getRegistrations: overrides.getRegistrations ?? vi.fn().mockResolvedValue([]),
    register: overrides.register ?? vi.fn(),
    ready: Promise.resolve(createRegistration('/push-sw.js')),
  };
  vi.stubGlobal('navigator', { serviceWorker });
  return serviceWorker;
}

async function loadHelper() {
  vi.resetModules();
  return import('./push-service-worker');
}

describe('push service worker registration', () => {
  beforeEach(() => {
    vi.stubEnv('DEV', false);
    installServiceWorkerContainer({});
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('reuses an active canonical production registration', async () => {
    const registration = createRegistration('/sw.js');
    const serviceWorker = installServiceWorkerContainer({
      getRegistrations: vi.fn().mockResolvedValue([registration]),
    });
    const { getPushServiceWorkerRegistration } = await loadHelper();

    await expect(getPushServiceWorkerRegistration()).resolves.toBe(registration);

    expect(serviceWorker.register).not.toHaveBeenCalled();
  });

  it('shares one in-flight registration request across concurrent callers', async () => {
    let resolveRegistration!: (registration: FakeRegistration) => void;
    const registration = createRegistration('/sw.js');
    const serviceWorker = installServiceWorkerContainer({
      register: vi.fn().mockImplementation(
        () => new Promise<FakeRegistration>((resolve) => { resolveRegistration = resolve; }),
      ),
    });
    const { getPushServiceWorkerRegistration } = await loadHelper();

    const first = getPushServiceWorkerRegistration();
    const second = getPushServiceWorkerRegistration();
    await vi.waitFor(() => expect(serviceWorker.register).toHaveBeenCalledTimes(1));
    resolveRegistration(registration);

    await expect(Promise.all([first, second])).resolves.toEqual([registration, registration]);
    expect(serviceWorker.register).toHaveBeenCalledTimes(1);
    expect(serviceWorker.register).toHaveBeenCalledWith('/sw.js', { scope: '/' });
  });

  it('migrates a root legacy push worker by updating its registration without unregistering', async () => {
    const legacyRegistration = createRegistration('/push-sw.js');
    const registration = createRegistration('/sw.js');
    const serviceWorker = installServiceWorkerContainer({
      getRegistrations: vi.fn().mockResolvedValue([legacyRegistration]),
      register: vi.fn().mockResolvedValue(registration),
    });
    const { getPushServiceWorkerRegistration } = await loadHelper();

    await expect(getPushServiceWorkerRegistration()).resolves.toBe(registration);

    expect(serviceWorker.register).toHaveBeenCalledWith('/sw.js', { scope: '/' });
    expect(legacyRegistration.unregister).not.toHaveBeenCalled();
  });

  it('ignores another scope and waits for the canonical worker to activate', async () => {
    const otherScope = createRegistration('/sw.js', {
      scope: `${location.origin}/other/`,
    });
    const installingWorker = createWorker('/sw.js', 'installing');
    const registration = createRegistration('/push-sw.js', {
      active: createWorker('/push-sw.js'),
      installing: installingWorker,
    });
    const serviceWorker = installServiceWorkerContainer({
      getRegistrations: vi.fn().mockResolvedValue([otherScope]),
      register: vi.fn().mockResolvedValue(registration),
    });
    const { getPushServiceWorkerRegistration } = await loadHelper();

    let settled = false;
    const pending = getPushServiceWorkerRegistration().then((result) => {
      settled = true;
      return result;
    });
    await Promise.resolve();
    await Promise.resolve();
    expect(settled).toBe(false);
    Object.defineProperty(registration, 'active', { value: installingWorker });
    installingWorker.setState('activated');

    await expect(pending).resolves.toBe(registration);
    expect(serviceWorker.register).toHaveBeenCalledWith('/sw.js', { scope: '/' });
    expect(otherScope.unregister).not.toHaveBeenCalled();
  });

  it('rejects an unsupported browser without registering a worker', async () => {
    vi.stubGlobal('navigator', {});
    const { getPushServiceWorkerRegistration } = await loadHelper();

    await expect(getPushServiceWorkerRegistration()).rejects.toThrow(
      'Service worker is not available.',
    );
  });

  it('uses the push handler path only in development', async () => {
    vi.stubEnv('DEV', true);
    const registration = createRegistration('/push-sw.js');
    const serviceWorker = installServiceWorkerContainer({
      register: vi.fn().mockResolvedValue(registration),
    });
    const { getPushServiceWorkerRegistration } = await loadHelper();

    await expect(getPushServiceWorkerRegistration()).resolves.toBe(registration);

    expect(serviceWorker.register).toHaveBeenCalledWith('/push-sw.js', { scope: '/' });
  });

  it('clears a failed registration promise so callers can retry', async () => {
    const registration = createRegistration('/sw.js');
    const serviceWorker = installServiceWorkerContainer({
      register: vi.fn().mockRejectedValueOnce(new Error('registration failed'))
        .mockResolvedValueOnce(registration),
    });
    const { getPushServiceWorkerRegistration } = await loadHelper();

    await expect(getPushServiceWorkerRegistration()).rejects.toThrow('registration failed');
    await expect(getPushServiceWorkerRegistration()).resolves.toBe(registration);
    expect(serviceWorker.register).toHaveBeenCalledTimes(2);
  });

  it('rejects a redundant worker and clears its activation listener', async () => {
    const redundantWorker = createWorker('/sw.js', 'installing');
    const removeListener = vi.spyOn(redundantWorker, 'removeEventListener');
    const addListener = vi.spyOn(redundantWorker, 'addEventListener');
    const registration = createRegistration('/push-sw.js', {
      installing: redundantWorker,
    });
    const serviceWorker = installServiceWorkerContainer({
      register: vi.fn().mockResolvedValue(registration),
    });
    const { getPushServiceWorkerRegistration } = await loadHelper();

    const pending = getPushServiceWorkerRegistration();
    await vi.waitFor(() => expect(addListener).toHaveBeenCalledWith('statechange', expect.any(Function)));
    redundantWorker.setState('redundant');
    await expect(pending).rejects.toThrow(
      'Service worker notifikasi gagal aktif.',
    );
    expect(removeListener).toHaveBeenCalledWith('statechange', expect.any(Function));
    expect(serviceWorker.register).toHaveBeenCalledTimes(1);
  });

  it('times out activation and allows a later retry', async () => {
    vi.useFakeTimers();
    const installingWorker = createWorker('/sw.js', 'installing');
    const registration = createRegistration('/push-sw.js', { installing: installingWorker });
    const serviceWorker = installServiceWorkerContainer({
      register: vi.fn().mockResolvedValueOnce(registration)
        .mockResolvedValueOnce(createRegistration('/sw.js')),
    });
    const { getPushServiceWorkerRegistration } = await loadHelper();

    const timedOut = getPushServiceWorkerRegistration();
    const timeoutExpectation = expect(timedOut).rejects.toThrow(
      'Service worker registration timed out.',
    );
    await vi.advanceTimersByTimeAsync(10_000);
    await timeoutExpectation;
    await expect(getPushServiceWorkerRegistration()).resolves.toBeTruthy();
    expect(serviceWorker.register).toHaveBeenCalledTimes(2);
  });
});
