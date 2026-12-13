import { describe, expect, it, vi } from 'vitest';
import { loadGwFile, parseGwFile } from './gwFile';
import { gwSample } from './testdata/gwSample';

const resp = (status: number, body: unknown) =>
  vi.fn(async (_url: string, _init?: RequestInit) => ({ status, ok: status >= 200 && status < 300, json: async () => body }) as Response);

describe('parseGwFile', () => {
  it('accepts a schema_version 1 file', () => {
    expect(parseGwFile(gwSample)).toBe(gwSample);
  });
  it('rejects other versions and wrong shapes', () => {
    expect(parseGwFile({ ...gwSample, schema_version: 2 })).toBeNull();
    expect(parseGwFile({ ...gwSample, squads: [] })).toBeNull();
    expect(parseGwFile(null)).toBeNull();
    expect(parseGwFile('x')).toBeNull();
  });
});

describe('loadGwFile', () => {
  it('fetches data/gw/{gw}.json and returns ready', async () => {
    const f = resp(200, gwSample);
    const r = await loadGwFile(15, undefined, f as unknown as typeof fetch);
    expect(r).toEqual({ state: 'ready', file: gwSample });
    expect(String(f.mock.calls[0]?.[0])).toMatch(/\/data\/gw\/15\.json$/);
  });
  it('maps 404 to missing', async () => {
    expect((await loadGwFile(1, undefined, resp(404, null) as unknown as typeof fetch)).state).toBe('missing');
  });
  it('maps a 200 with a non-JSON content-type (dev server index.html fallback) to missing', async () => {
    const html = vi.fn(async (_u: string, _i?: RequestInit) =>
      ({ status: 200, ok: true, headers: new Headers({ 'content-type': 'text/html' }), json: async () => { throw new SyntaxError('x'); } }) as unknown as Response);
    expect((await loadGwFile(1, undefined, html as unknown as typeof fetch)).state).toBe('missing');
  });
  it('maps other HTTP failures, bad schema and bad JSON to error without throwing', async () => {
    expect((await loadGwFile(1, undefined, resp(500, null) as unknown as typeof fetch)).state).toBe('error');
    expect((await loadGwFile(1, undefined, resp(200, { schema_version: 2 }) as unknown as typeof fetch)).state).toBe('error');
    const badJson = vi.fn(async () => ({ status: 200, ok: true, json: async () => { throw new SyntaxError('x'); } }) as unknown as Response);
    expect((await loadGwFile(1, undefined, badJson as unknown as typeof fetch)).state).toBe('error');
    const net = vi.fn(async () => { throw new TypeError('network'); });
    expect((await loadGwFile(1, undefined, net as unknown as typeof fetch)).state).toBe('error');
  });
});
