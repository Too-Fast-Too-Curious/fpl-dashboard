import { dataUrl } from './paths';

/** Header the service worker (public/sw.js) adds to a response it served from its cache because the network failed. */
export const OFFLINE_HEADER = 'x-fpl-offline';

/** True when the service worker answered from its saved copy. */
export function isOfflineCopy(res: Pick<Response, 'headers'>): boolean {
  return res.headers?.get(OFFLINE_HEADER) === '1';
}

/** URL of the worker script. The version is part of the URL, so each release installs a new worker. */
export function serviceWorkerUrl(version: string, base?: string): string {
  return `${dataUrl('sw.js', base)}?v=${encodeURIComponent(version)}`;
}

/**
 * Register the worker after the page has loaded. Production builds only: in dev it would cache
 * Vite's module requests. A failure is logged and never breaks the app.
 */
export function registerServiceWorker(version: string, enabled: boolean = import.meta.env.PROD): void {
  if (!enabled || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  const start = () => {
    navigator.serviceWorker
      .register(serviceWorkerUrl(version), { scope: dataUrl('') })
      .catch((err: unknown) => console.error('Service worker registration failed', err));
  };
  if (document.readyState === 'complete') start();
  else window.addEventListener('load', start, { once: true });
}
