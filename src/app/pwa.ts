/**
 * Service worker registration: the app shell is precached, and a new version waits until the person asks
 * for it. Hand-rolled instead of `virtual:pwa-register`, which needs `workbox-window` as a direct
 * dependency. The generated worker activates on a SKIP_WAITING message (registerType 'prompt').
 */
export interface StartOptions {
  /** Defaults to `navigator.serviceWorker`, in production builds only. */
  container?: ServiceWorkerContainer;
  reload?: () => void;
}

export interface AppUpdate {
  start(options?: StartOptions): void;
  subscribe(listener: () => void): () => void;
  /** A new version is installed and waiting. */
  ready(): boolean;
  /** Switches to the new version and reloads this page. */
  apply(): void;
}

export function createAppUpdate(): AppUpdate {
  const listeners = new Set<() => void>();
  let waiting: ServiceWorker | null = null;
  let container: ServiceWorkerContainer | undefined;
  let reload = (): void => window.location.reload();

  const offer = (worker: ServiceWorker): void => {
    waiting = worker;
    listeners.forEach((listener) => listener());
  };

  const watch = (registration: ServiceWorkerRegistration): void => {
    // With no active worker this is the first install, not an update.
    if (registration.waiting && registration.active) offer(registration.waiting);
    const followed = new WeakSet<ServiceWorker>();
    const follow = (next: ServiceWorker | null): void => {
      if (!next || followed.has(next)) return;
      followed.add(next);
      next.addEventListener('statechange', () => {
        if (next.state === 'installed' && registration.active) offer(next);
      });
    };
    // The browser may have started installing before `register` resolved: `updatefound` may already have fired.
    follow(registration.installing);
    registration.addEventListener('updatefound', () => follow(registration.installing));
  };

  return {
    start(options = {}) {
      const supported = import.meta.env.PROD && 'serviceWorker' in navigator;
      container = options.container ?? (supported ? navigator.serviceWorker : undefined);
      reload = options.reload ?? reload;
      container
        ?.register('/sw.js')
        .then(watch)
        // Without it the app still works, only not offline.
        .catch((err: unknown) => console.warn('could not register the service worker', err));
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    ready: () => waiting !== null,
    apply() {
      // Another tab may have switched already: then there is nothing left to wait for.
      if (waiting?.state !== 'installed' || !container) return reload();
      container.addEventListener('controllerchange', () => reload(), { once: true });
      waiting.postMessage({ type: 'SKIP_WAITING' });
    },
  };
}

export const appUpdate = createAppUpdate();
