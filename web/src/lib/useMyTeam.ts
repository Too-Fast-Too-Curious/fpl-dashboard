import { useCallback, useState } from 'react';

/** localStorage key. Value: a manager id, or DISMISSED when the prompt was closed without a choice. */
export const MY_TEAM_KEY = 'fpl.myTeam';
const DISMISSED = 'dismissed';
const ID = /^[1-9]\d{0,11}$/;

export type MyTeamPref = { kind: 'unset' } | { kind: 'dismissed' } | { kind: 'team'; id: number };

/** Parse the stored value; anything unexpected counts as unset. Pure, exported for tests. */
export function parseMyTeam(raw: string | null): MyTeamPref {
  if (raw === DISMISSED) return { kind: 'dismissed' };
  if (raw && ID.test(raw)) return { kind: 'team', id: Number(raw) };
  return { kind: 'unset' };
}

function read(): MyTeamPref {
  try {
    return parseMyTeam(window.localStorage.getItem(MY_TEAM_KEY));
  } catch {
    return { kind: 'unset' }; // storage blocked
  }
}

function write(value: string): void {
  try {
    window.localStorage.setItem(MY_TEAM_KEY, value);
  } catch {
    /* not persisted; still applies for this visit */
  }
}

/** "Which team is yours?" choice, persisted in localStorage. */
export function useMyTeam(): { pref: MyTeamPref; choose: (id: number) => void; dismiss: () => void } {
  const [pref, setPref] = useState<MyTeamPref>(read);
  const choose = useCallback((id: number) => {
    write(String(id));
    setPref({ kind: 'team', id });
  }, []);
  const dismiss = useCallback(() => {
    write(DISMISSED);
    setPref({ kind: 'dismissed' });
  }, []);
  return { pref, choose, dismiss };
}
