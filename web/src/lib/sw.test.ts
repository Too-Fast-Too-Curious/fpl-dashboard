import { describe, expect, it } from 'vitest';
// The worker is a plain script in public/. Its pure helpers sit between two markers and are run here as is.
import source from '../../public/sw.js?raw';
import { OFFLINE_HEADER } from './serviceWorker';

interface Route {
  strategy: 'pass' | 'cache-first' | 'network-first';
  key?: string;
  navigate?: boolean;
}
interface Helpers {
  FALLBACK_HEADER: string;
  cacheName: (version?: string) => string;
  versionFrom: (search?: string) => string;
  route: (req: { method: string; url: string; mode?: string }, scope: string) => Route;
  cacheable: (res: unknown) => boolean;
  assetUrls: (html: string, scope: string) => string[];
  isDataKey: (key: string, scope: string) => boolean;
  keepKey: (key: string, scope: string, code: string) => boolean;
}

const body = /\/\* helpers:start \*\/([\s\S]*?)\/\* helpers:end \*\//.exec(source)?.[1] ?? '';
const helpers = new Function(
  `${body}; return { FALLBACK_HEADER, cacheName, versionFrom, route, cacheable, assetUrls, isDataKey, keepKey };`,
)() as Helpers;

const ORIGIN = 'https://example.test';
const SCOPE = `${ORIGIN}/fpl-dashboard/`;
const get = (path: string, mode = 'cors') => helpers.route({ method: 'GET', url: path, mode }, SCOPE);

describe('service worker helpers', () => {
  it('finds the helper block', () => {
    expect(body.length).toBeGreaterThan(100);
  });

  it('uses the header the app reads', () => {
    expect(helpers.FALLBACK_HEADER).toBe(OFFLINE_HEADER);
  });

  it('reads the version from its own URL', () => {
    expect(helpers.versionFrom('?v=1.3.0')).toBe('1.3.0');
    expect(helpers.versionFrom('?x=1&v=2.0.0-rc.1')).toBe('2.0.0-rc.1');
    expect(helpers.versionFrom('')).toBe('dev');
    expect(helpers.versionFrom(undefined)).toBe('dev');
    expect(helpers.cacheName('1.3.0')).toBe('fpl-dashboard-1.3.0');
    expect(helpers.cacheName('1.3.0')).not.toBe(helpers.cacheName('1.3.1'));
  });

  it('leaves cross-origin requests alone, Premier League images included', () => {
    expect(get('https://images.example.org/kits/shirt_1.png')).toEqual({ strategy: 'pass' });
    expect(get('https://images.example.org/fpl-dashboard/assets/a.js')).toEqual({ strategy: 'pass' });
    expect(get('http://example.test/fpl-dashboard/data/league.json')).toEqual({ strategy: 'pass' });
  });

  it('leaves non-GET requests, other paths on the origin and its own script alone', () => {
    expect(helpers.route({ method: 'POST', url: `${SCOPE}data/league.json` }, SCOPE)).toEqual({ strategy: 'pass' });
    expect(helpers.route({ method: 'HEAD', url: `${SCOPE}assets/a.js` }, SCOPE)).toEqual({ strategy: 'pass' });
    expect(get(`${ORIGIN}/other-site/data/league.json`)).toEqual({ strategy: 'pass' });
    expect(get(`${ORIGIN}/fpl-dashboard-2/assets/a.js`)).toEqual({ strategy: 'pass' });
    expect(get(`${SCOPE}sw.js?v=1.3.0`)).toEqual({ strategy: 'pass' });
    expect(helpers.route({ method: 'GET', url: 'not a url' }, SCOPE)).toEqual({ strategy: 'pass' });
  });

  it('serves hashed build files cache-first', () => {
    expect(get(`${SCOPE}assets/index-AbC123.js`)).toEqual({
      strategy: 'cache-first',
      key: `${SCOPE}assets/index-AbC123.js`,
      navigate: false,
    });
    expect(get(`${SCOPE}assets/kanit-thai-400.woff2`).strategy).toBe('cache-first');
  });

  it('serves data network-first under a key without the cache-busting query', () => {
    const want = { strategy: 'network-first', key: `${SCOPE}data/league.json`, navigate: false };
    expect(get(`${SCOPE}data/league.json?t=1765612800000`)).toEqual(want);
    expect(get(`${SCOPE}data/league.json?t=1765612900000`)).toEqual(want);
    expect(get(`${SCOPE}data/league.json`)).toEqual(want);
    expect(get(`${SCOPE}data/gw/15.json`).key).toBe(`${SCOPE}data/gw/15.json`);
    expect(get(`${SCOPE}data/supporters.json`).strategy).toBe('network-first');
    expect(get(`${SCOPE}data/season/fixtures.json`).strategy).toBe('network-first');
    expect(get(`${SCOPE}manifest.webmanifest`).strategy).toBe('network-first');
  });

  it('keeps one saved page for every in-app URL', () => {
    const want = { strategy: 'network-first', key: SCOPE, navigate: true };
    expect(get(SCOPE, 'navigate')).toEqual(want);
    expect(get(`${SCOPE}?gw=12&lang=en&m=101`, 'navigate')).toEqual(want);
    expect(get(`${SCOPE}index.html`, 'navigate')).toEqual(want);
    // A file opened directly in a tab must not replace the saved page.
    expect(get(`${SCOPE}data/league.json`, 'navigate')).toEqual({
      strategy: 'network-first',
      key: `${SCOPE}data/league.json`,
      navigate: false,
    });
  });

  it('saves only complete same-origin responses', () => {
    expect(helpers.cacheable({ ok: true, status: 200, type: 'basic' })).toBe(true);
    expect(helpers.cacheable({ ok: false, status: 404, type: 'basic' })).toBe(false);
    expect(helpers.cacheable({ ok: false, status: 0, type: 'opaque' })).toBe(false);
    expect(helpers.cacheable({ ok: true, status: 206, type: 'basic' })).toBe(false);
    expect(helpers.cacheable({ ok: true, status: 200, type: 'cors' })).toBe(false);
    expect(helpers.cacheable(undefined)).toBe(false);
  });

  it('lists the build files named in the page, once each, same origin only', () => {
    const html = `<link rel="icon" href="/fpl-dashboard/favicon.svg" />
      <script type="module" crossorigin src="/fpl-dashboard/assets/index-AbC123.js"></script>
      <link rel="stylesheet" crossorigin href="/fpl-dashboard/assets/index-XyZ789.css">
      <link rel="modulepreload" href="/fpl-dashboard/assets/index-AbC123.js">
      <script src="https://cdn.example.org/fpl-dashboard/assets/other.js"></script>`;
    expect(helpers.assetUrls(html, SCOPE)).toEqual([
      `${SCOPE}assets/index-AbC123.js`,
      `${SCOPE}assets/index-XyZ789.css`,
    ]);
    expect(helpers.assetUrls('', SCOPE)).toEqual([]);
  });

  it('knows which saved entries are data files', () => {
    expect(helpers.isDataKey(`${SCOPE}data/gw/3.json`, SCOPE)).toBe(true);
    expect(helpers.isDataKey(`${SCOPE}assets/index-AbC123.js`, SCOPE)).toBe(false);
    expect(helpers.isDataKey(`${ORIGIN}/other-site/data/league.json`, SCOPE)).toBe(false);
  });

  it('keeps data and the pictures the new build still uses when the version changes', () => {
    const code = 'const a="/fpl-dashboard/assets/101-coffee-AbC123.webp";';
    const keep = (path: string) => helpers.keepKey(path, SCOPE, code);
    expect(keep(`${SCOPE}data/gw/3.json`)).toBe(true);
    expect(keep(`${SCOPE}assets/101-coffee-AbC123.webp`)).toBe(true);
    expect(keep(`${SCOPE}assets/101-coffee-Old999.webp`)).toBe(false);
    expect(keep(`${SCOPE}assets/index-AbC123.js`)).toBe(false);
    expect(keep(`${ORIGIN}/other-site/assets/101-coffee-AbC123.webp`)).toBe(false);
  });
});
