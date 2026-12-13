import { useCallback, useEffect, useState } from 'react';
import { dataUrl } from './paths';
import { parseLeagueData, type LeagueData } from './league';

export type LoadState =
  | { status: 'loading' }
  | { status: 'error' }
  /** `reloadFailed`: the last reload failed; `data` is still the last good load. */
  | { status: 'ready'; data: LeagueData; updatedAt: Date | null; reloadFailed: boolean };

/** Fetch data/league.json relative to the deploy base path, with cache-busting. */
export function useLeagueData(): { state: LoadState; reload: () => void } {
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    const ctrl = new AbortController();
    const url = `${dataUrl('data/league.json')}?t=${Date.now()}`;
    fetch(url, { signal: ctrl.signal, cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = parseLeagueData(await res.json());
        const lm = res.headers.get('last-modified');
        const updatedAt = lm ? new Date(lm) : null;
        setState({
          status: 'ready',
          data,
          updatedAt: updatedAt && !Number.isNaN(updatedAt.getTime()) ? updatedAt : null,
          reloadFailed: false,
        });
      })
      .catch((err: unknown) => {
        if (ctrl.signal.aborted) return;
        console.error('Failed to load data/league.json', err);
        // Keep data already shown: a failed reload is a notice, not the error card.
        setState((s) => (s.status === 'ready' ? { ...s, reloadFailed: true } : { status: 'error' }));
      });
    return () => ctrl.abort();
  }, [nonce]);

  const reload = useCallback(() => {
    setState((s) => (s.status === 'ready' ? s : { status: 'loading' }));
    setNonce((n) => n + 1);
  }, []);

  return { state, reload };
}
