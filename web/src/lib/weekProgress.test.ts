import { describe, expect, it } from 'vitest';
import { tFor } from '../i18n/I18nProvider';
import type { GwFile } from './gwFile';
import { gwSample } from './testdata/gwSample';
import { chipName, weekProgress } from './weekProgress';

const withStatus = (status: 'pre' | 'ft'): GwFile => ({
  ...gwSample,
  fixtures: gwSample.fixtures.map((f) => ({ ...f, status })),
});

describe('weekProgress', () => {
  it('counts the XI, or all 15 on Bench Boost, and carries the chip', () => {
    const p = weekProgress(gwSample);
    expect(p.get(1001)).toMatchObject({ total: 11, chip: '3xc', chipLabel: 'TC' });
    expect(p.get(1002)).toMatchObject({ total: 11, chip: null, chipLabel: null });
    expect(p.get(1003)).toMatchObject({ total: 15, chip: 'bboost', chipLabel: 'BB' });
  });

  it('is 0 before any kickoff', () => {
    for (const v of weekProgress(withStatus('pre')).values()) expect(v.played).toBe(0);
  });

  it('counts every player whose team has a fixture once all have started', () => {
    const file = withStatus('ft');
    const teams = new Set(file.fixtures.flatMap((f) => [f.home, f.away]));
    const teamOf = new Map(file.players.map((pl) => [pl.el, pl.team]));
    for (const [id, v] of weekProgress(file)) {
      const counted = file.squads[String(id)]!.picks.filter((pk) => pk.pos <= v.total);
      const expected = counted.filter((pk) => teams.has(teamOf.get(pk.el)!)).length;
      expect(v.played).toBe(expected);
      expect(v.played).toBeLessThanOrEqual(v.total);
    }
  });

  it('counts only players whose own team has started', () => {
    // Start just one fixture: only players of its two teams count.
    const first = gwSample.fixtures[0]!;
    const file: GwFile = {
      ...gwSample,
      fixtures: gwSample.fixtures.map((f) => ({ ...f, status: f.id === first.id ? 'live' : 'pre' })),
    };
    const teamOf = new Map(file.players.map((pl) => [pl.el, pl.team]));
    const p = weekProgress(file).get(1002)!;
    const expected = file.squads['1002']!.picks.filter(
      (pk) => pk.pos <= 11 && [first.home, first.away].includes(teamOf.get(pk.el)!),
    ).length;
    expect(p.played).toBe(expected);
  });
});

describe('chipName', () => {
  it('gives the full localized name', () => {
    expect(chipName('freehit', tFor('en'))).toBe('Free Hit');
    expect(chipName(null, tFor('en'))).toBe('');
  });
});
