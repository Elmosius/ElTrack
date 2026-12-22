const REGISTRATION_TIMEOUT_MS = 10_000;

let registrationPromise: Promise<ServiceWorkerRegistration> | undefined;

function getWorkerPath() {
  return import.meta.env.DEV ? '/push-sw.js' : '/sw.js';
}

function getScriptPath(worker: ServiceWorker | null) {
  if (!worker) return null;
  try {
    const url = new URL(worker.scriptURL);
    return url.origin === window.location.origin ? url.pathname : null;
  } catch {
    return null;
  }
}

function isRootScope(registration: ServiceWorkerRegistration) {
  return new URL(registration.scope).href === new URL('/', window.location.origin).href;
}

function withTimeout<T>(promise: Promise<T>, deadline: number) {
  const remaining = deadline - Date.now();
  if (remaining <= 0) return Promise.reject(new Error('Service worker registration timed out.'));
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    promise,
    new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => reject(new Error('Service worker registration timed out.')), remaining);
    }),
  ]).finally(() => {
    if (timer !== undefined) clearTimeout(timer);
  });
}

function waitUntilActive(registration: ServiceWorkerRegistration, path: string, deadline: number) {
  if (getScriptPath(registration.active) === path && registration.active?.state === 'activated') {
    return Promise.resolve(registration);
  }
  const worker = [registration.installing, registration.waiting, registration.active]
    .find((candidate) => getScriptPath(candidate) === path);
  if (!worker) return Promise.reject(new Error('Service worker notifikasi gagal aktif.'));
  if (worker.state === 'redundant') return Promise.reject(new Error('Service worker notifikasi gagal aktif.'));

  return withTimeout(new Promise<ServiceWorkerRegistration>((resolve, reject) => {
    const cleanup = () => worker.removeEventListener('statechange', onStateChange);
    const onStateChange = () => {
      if (worker.state === 'redundant') {
        cleanup();
        reject(new Error('Service worker notifikasi gagal aktif.'));
      } else if (worker.state === 'activated' && getScriptPath(registration.active) === path) {
        cleanup();
        resolve(registration);
      }
    };
    worker.addEventListener('statechange', onStateChange);
    onStateChange();
  }), deadline);
}

async function registerCanonicalWorker() {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    throw new Error('Service worker is not available.');
  }
  const deadline = Date.now() + REGISTRATION_TIMEOUT_MS;
  const path = getWorkerPath();
  const registrations = await withTimeout(navigator.serviceWorker.getRegistrations(), deadline);
  const rootRegistrations = registrations.filter(isRootScope);
  const canonical = rootRegistrations.find((registration) =>
    [registration.active, registration.waiting, registration.installing]
      .some((worker) => getScriptPath(worker) === path),
  );
  const legacy = rootRegistrations.find((registration) =>
    [registration.active, registration.waiting, registration.installing]
      .some((worker) => getScriptPath(worker) === '/push-sw.js'),
  );
  const registration = canonical ?? await withTimeout(
    navigator.serviceWorker.register(path, { scope: '/' }),
    deadline,
  );
  // Registering the canonical script over the same root scope updates a legacy worker
  // in place. Keep this reference explicit to document that no registration is removed.
  void legacy;
  return waitUntilActive(registration, path, deadline);
}

export function getPushServiceWorkerRegistration(): Promise<ServiceWorkerRegistration> {
  registrationPromise ??= registerCanonicalWorker().catch((error: unknown) => {
    registrationPromise = undefined;
    throw error;
  });
  return registrationPromise;
}
