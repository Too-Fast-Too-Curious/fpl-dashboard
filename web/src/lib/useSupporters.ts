import { useEffect, useState } from 'react';
import { dataUrl } from './paths';
import { NO_SUPPORTERS, parseSupporters, type Supporters } from './supporters';

/** Fetch supporters.json from data/. Optional: any failure means no shirts, never an error state. */
export function useSupporters(): Supporters {
  const [s, setS] = useState<Supporters>(NO_SUPPORTERS);
  useEffect(() => {
    const ctrl = new AbortController();
    fetch(dataUrl('data/supporters.json'), { signal: ctrl.signal, cache: 'no-cache' })
      .then((res) => (res.ok ? res.json() : null))
      .then((json: unknown) => {
        const parsed = json === null ? NO_SUPPORTERS : parseSupporters(json);
        if (json !== null && parsed === NO_SUPPORTERS) console.warn('supporters.json ignored: unexpected shape');
        setS(parsed);
      })
      .catch(() => {
        /* missing or not JSON: no shirts */
      });
    return () => ctrl.abort();
  }, []);
  return s;
}
