import { describe, expect, it } from 'vitest';
import { armband, autosubMark, hasBench, headerScore, pointsText, shownPoints } from './squadSheet';
import { tFor } from '../i18n/I18nProvider';
import { squadView, type SquadRow } from './squad';
import { gwSample } from './testdata/gwSample';

const base: SquadRow = {
  el: 1, name: 'X', pos: 3, slot: 1, code: null, teamCode: null, teamShort: null,
  pts: 5, played: true, mult: 1, points: 5, captain: false, vice: false, autosub: null,
};

describe('armband', () => {
  it('shows C with the multiplier from mult, not from the flag', () => {
    expect(armband({ ...base, captain: true, mult: 2 })).toEqual({ badge: 'C', mult: '×2' });
    expect(armband({ ...base, captain: true, mult: 3 })).toEqual({ badge: 'C', mult: '×3' });
  });
  it('shows C without a multiplier when the captain did not get one', () => {
    expect(armband({ ...base, captain: true, mult: 1 })).toEqual({ badge: 'C', mult: null });
    expect(armband({ ...base, captain: true, mult: 0 })).toEqual({ badge: 'C', mult: null });
  });
  it('shows V and only shows a multiplier above 1', () => {
    expect(armband({ ...base, vice: true })).toEqual({ badge: 'V', mult: null });
    expect(armband({ ...base, vice: true, mult: 2 })).toEqual({ badge: 'V', mult: '×2' });
  });
  it('gives nothing for a plain player', () => {
    expect(armband(base)).toEqual({ badge: null, mult: null });
  });
});

describe('autosubMark', () => {
  it('maps in and out to arrows with a Thai label', () => {
    expect(autosubMark('in', tFor('th'))).toEqual({ glyph: '↑', label: 'ลงแทน' });
    expect(autosubMark('out', tFor('th'))).toEqual({ glyph: '↓', label: 'ถูกเปลี่ยนออก' });
    expect(autosubMark(null, tFor('th'))).toBeNull();
  });
});

describe('pointsText', () => {
  it('uses the real minus sign for negatives', () => {
    expect(pointsText(-2)).toBe('−2');
    expect(pointsText(0)).toBe('0');
    expect(pointsText(12)).toBe('12');
  });
});

describe('hasBench', () => {
  it('is false on Bench Boost and true otherwise', () => {
    expect(hasBench(squadView(gwSample, 1003)!)).toBe(false);
    expect(hasBench(squadView(gwSample, 1002)!)).toBe(true);
  });
});

describe('shownPoints', () => {
  it('uses points in the XI, including the zeroed auto-sub out', () => {
    expect(shownPoints({ ...base, mult: 2, points: 10 }, false)).toBe(10);
    expect(shownPoints({ ...base, mult: 0, points: 0, autosub: 'out' }, false)).toBe(0);
  });
  it('shows what a bench player scored, and counted points for the one who came on', () => {
    expect(shownPoints({ ...base, mult: 0, points: 0, pts: 4 }, true)).toBe(4);
    expect(shownPoints({ ...base, mult: 0, points: 4, pts: 4, autosub: 'in' }, true)).toBe(4);
  });
});

describe('headerScore', () => {
  const row = { net: 40, raw: 44, hit: 4 };
  it('uses the league row without a view (loading, missing, error)', () => {
    expect(headerScore(row, null)).toEqual({ net: 40, raw: 44, hit: 4 });
  });
  it('uses the GW file view when it disagrees with the league row, with raw = net + hit', () => {
    expect(headerScore(row, { net: 54, hit: 8 })).toEqual({ net: 54, raw: 62, hit: 8 });
    expect(headerScore(row, { net: 50, hit: 0 })).toEqual({ net: 50, raw: 50, hit: 0 });
  });
  it('matches the sample file: net 54, hit 4, raw 58', () => {
    const v = squadView(gwSample, 1001)!;
    expect(headerScore({ net: 1, raw: 1, hit: 0 }, v)).toEqual({ net: 54, raw: 58, hit: 4 });
  });
});
