import { describe, expect, it } from 'vitest';
import manifestText from '../../public/manifest.webmanifest?raw';
import html from '../../index.html?raw';
import config from '../../vite.config.ts?raw';
import { isOfflineCopy, OFFLINE_HEADER, registerServiceWorker, serviceWorkerUrl } from './serviceWorker';

describe('serviceWorkerUrl', () => {
  it('sits under the deploy base and carries the app version', () => {
    expect(serviceWorkerUrl('1.3.0', '/fpl-dashboard/')).toBe('/fpl-dashboard/sw.js?v=1.3.0');
    expect(serviceWorkerUrl('1.3.0', '/fpl-dashboard')).toBe('/fpl-dashboard/sw.js?v=1.3.0');
    expect(serviceWorkerUrl('2.0.0+build 1', '/')).toBe('/sw.js?v=2.0.0%2Bbuild%201');
  });
});

describe('isOfflineCopy', () => {
  it('is true only for a response the worker marked', () => {
    expect(isOfflineCopy(new Response('{}', { headers: { [OFFLINE_HEADER]: '1' } }))).toBe(true);
    expect(isOfflineCopy(new Response('{}'))).toBe(false);
    expect(isOfflineCopy(new Response('{}', { headers: { [OFFLINE_HEADER]: '0' } }))).toBe(false);
  });
});

describe('registerServiceWorker', () => {
  it('does nothing when disabled or where there is no service worker support', () => {
    expect(() => registerServiceWorker('1.3.0', false)).not.toThrow();
    // The node test environment has no navigator.serviceWorker.
    expect(() => registerServiceWorker('1.3.0', true)).not.toThrow();
  });
});

describe('web manifest', () => {
  const manifest = JSON.parse(manifestText) as {
    start_url: string;
    scope: string;
    display: string;
    theme_color: string;
    icons: { src: string; sizes: string; purpose: string }[];
  };
  const base = /base:\s*'([^']+)'/.exec(config)?.[1];

  it('starts and is scoped at the deploy base', () => {
    expect(base).toBe('/fpl-dashboard/');
    expect(manifest.start_url).toBe(base);
    expect(manifest.scope).toBe(base);
    expect(manifest.display).toBe('standalone');
  });

  it('uses the page theme colour', () => {
    const theme = /<meta name="theme-color" content="([^"]+)"/.exec(html)?.[1];
    expect(manifest.theme_color).toBe(theme);
  });

  it('has 192 and 512 icons and a maskable one, with paths relative to the manifest', () => {
    const find = (sizes: string, purpose: string) => manifest.icons.find((i) => i.sizes === sizes && i.purpose === purpose);
    expect(find('192x192', 'any')).toBeDefined();
    expect(find('512x512', 'any')).toBeDefined();
    expect(find('512x512', 'maskable')).toBeDefined();
    for (const icon of manifest.icons) expect(icon.src).toMatch(/^[\w-]+\.png$/);
  });

  it('is linked from index.html with an apple touch icon', () => {
    expect(html).toContain('<link rel="manifest" href="/manifest.webmanifest" />');
    expect(html).toContain('<link rel="apple-touch-icon" href="/apple-touch-icon.png" />');
  });
});
