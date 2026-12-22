import { getPushServiceWorkerRegistration } from './lib/push-service-worker';

void getPushServiceWorkerRegistration()
  .then((registration) => {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        void registration.update().catch(() => undefined);
      }
    });
  })
  .catch(() => undefined);
