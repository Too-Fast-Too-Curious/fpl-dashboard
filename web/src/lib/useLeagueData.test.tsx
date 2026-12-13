// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { leagueSample } from './testdata/leagueSample';
import { useLeagueData } from './useLeagueData';

const ok = () => new Response(JSON.stringify(leagueSample), { status: 200, headers: { 'content-type': 'application/json' } });

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('useLeagueData', () => {
  it('a reload that fails after a successful load keeps the data and flags the failure', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const fetchMock = vi.fn(async () => ok());
    vi.stubGlobal('fetch', fetchMock);
    const { result } = renderHook(() => useLeagueData());
    await waitFor(() => expect(result.current.state.status).toBe('ready'));
    expect(result.current.state).toMatchObject({ status: 'ready', reloadFailed: false });

    fetchMock.mockImplementationOnce(async () => {
      throw new TypeError('network down');
    });
    act(() => result.current.reload());
    await waitFor(() => expect(result.current.state).toMatchObject({ reloadFailed: true }));
    const s = result.current.state;
    expect(s.status).toBe('ready');
    expect(s.status === 'ready' && s.data.league_name).toBe('Synthetic Coffee League');

    act(() => result.current.reload());
    await waitFor(() => expect(result.current.state).toMatchObject({ status: 'ready', reloadFailed: false }));
  });

  it('flags data the service worker served from its saved copy, and keeps its time', async () => {
    const saved = () =>
      new Response(JSON.stringify(leagueSample), {
        status: 200,
        headers: { 'x-fpl-offline': '1', 'last-modified': 'Sat, 12 Dec 2026 08:07:00 GMT' },
      });
    const fetchMock = vi.fn(async () => saved());
    vi.stubGlobal('fetch', fetchMock);
    const { result } = renderHook(() => useLeagueData());
    await waitFor(() => expect(result.current.state.status).toBe('ready'));
    const s = result.current.state;
    expect(s).toMatchObject({ status: 'ready', offline: true, reloadFailed: false });
    expect(s.status === 'ready' && s.updatedAt?.toISOString()).toBe('2026-12-12T08:07:00.000Z');

    fetchMock.mockImplementationOnce(async () => ok());
    act(() => result.current.reload());
    await waitFor(() => expect(result.current.state).toMatchObject({ status: 'ready', offline: false }));
  });

  it('a first load that fails is an error', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn(async () => new Response('nope', { status: 500 })));
    const { result } = renderHook(() => useLeagueData());
    await waitFor(() => expect(result.current.state.status).toBe('error'));
  });
});
