import { describe, expect, it } from 'vitest';
import { fixtureDays } from './fixtures';
import { tFor } from '../i18n/I18nProvider';
import { hasOwners, ownerInitials, statParts, statusView } from './fixtureUi';
import { gwSample } from './testdata/gwSample';

const owners = new Map([
  [1001, { short: 'Aom' }],
  [1002, { short: 'Bee' }],
  [1003, { short: 'Cat' }],
]);
const t = tFor('th');
const rows = fixtureDays(gwSample, owners, t, 'th').flatMap((d) => d.fixtures);
const byId = (id: number) => rows.find((r) => r.id === id)!;
const NOW = new Date('2026-12-13T13:00:00Z');

describe('statusView', () => {
  it('ft shows score with no note', () => {
    expect(statusView(byId(501), NOW, t)).toEqual({ tone: 'done', label: 'FT', note: null, showScore: true });
  });
  it('ft_provisional flags unconfirmed bonus', () => {
    const v = statusView(byId(502), NOW, t);
    expect(v.note).toBe('โบนัสยังไม่ยืนยัน');
    expect(v.showScore).toBe(true);
  });
  it('live keeps the LIVE ณ label and the score', () => {
    expect(statusView(byId(503), NOW, t)).toMatchObject({ tone: 'live', label: 'LIVE ณ 20:15', showScore: true });
  });
  it('future kickoff shows the time and no score', () => {
    const v = statusView(byId(505), new Date('2026-12-13T13:00:00Z'), t);
    expect(v).toMatchObject({ tone: 'pre', label: '02:00', showScore: false });
  });
  it('pre with kickoff in the past says in play, waiting, with no score', () => {
    const v = statusView(byId(505), new Date(new Date(byId(505).ko).getTime() + 60_000), t);
    expect(v).toEqual({ tone: 'wait', label: 'กำลังแข่ง · รออัปเดต', note: null, showScore: false });
  });
});

describe('row expansion data', () => {
  it('statParts keeps only non-zero figures in goals, assists, bonus order', () => {
    expect(statParts({ goals: 1, assists: 0, bonus: 3 }, t).map((p) => [p.key, p.value])).toEqual([
      ['goals', 1],
      ['bonus', 3],
    ]);
    expect(statParts({ goals: 0, assists: 0, bonus: 0 }, t)).toEqual([]);
  });
  it('hasOwners is true for a fixture with owned players, with players sorted by GW pts', () => {
    const f = byId(501);
    expect(hasOwners(f)).toBe(true);
    const pts = f.players.map((p) => p.gwPts);
    expect([...pts].sort((a, b) => b - a)).toEqual(pts);
  });
  it('shows the empty state when nobody in the league owns a player', () => {
    const none = { players: [], owners: [] };
    expect(hasOwners(none)).toBe(false);
    expect(t('fx.no_owners')).toBe('ไม่มีใครในลีกมีนักเตะ');
  });
  it('a fixture whose players have no known owners is also empty', () => {
    const f = fixtureDays(gwSample, new Map(), t, 'th').flatMap((d) => d.fixtures)[0]!;
    expect(hasOwners(f)).toBe(false);
  });
});

describe('statusView clock', () => {
  it('flips a pre fixture to waiting once a later now passes kickoff', () => {
    const f = byId(505);
    const before = new Date(new Date(f.ko).getTime() - 60_000);
    const after = new Date(new Date(f.ko).getTime() + 60_000);
    expect(statusView(f, before, t).tone).toBe('pre');
    expect(statusView(f, after, t).tone).toBe('wait');
  });
});

describe('ownerInitials', () => {
  const init = (names: string[]) => [...ownerInitials(names.map((team_name, i) => ({ id: i + 1, team_name }))).values()];
  it('takes the first letter of up to 3 words, uppercase', () => {
    expect(init(['Mandarin Orange FC'])).toEqual(['MOF']);
    expect(init(['one two three four'])).toEqual(['OTT']);
  });
  it('takes the first 2 letters of a single word, first uppercase', () => {
    expect(init(['bhahbhah'])).toEqual(['Bh']);
  });
  it('keeps Thai combining marks attached', () => {
    expect(init(['กาแฟ ร้อน'])).toEqual(['กร้']);
    expect(init(['กาแฟ'])).toEqual(['กา']);
    expect(init(['ที่หนึ่ง'])).toEqual(['ที่ห']);
  });
  it('extends colliding initials letter by letter, by manager id', () => {
    const m = ownerInitials([
      { id: 2, team_name: 'Alpha' },
      { id: 1, team_name: 'Alpine' },
      { id: 3, team_name: 'Zed' },
    ]);
    expect(m.get(1)).toBe('Alpi');
    expect(m.get(2)).toBe('Alph');
    expect(m.get(3)).toBe('Ze');
    expect(new Set(m.values()).size).toBe(3);
  });
  it('is stable regardless of input order', () => {
    const a = [{ id: 1, team_name: 'Red Fox' }, { id: 2, team_name: 'Rapid Frogs' }];
    expect(ownerInitials(a)).toEqual(ownerInitials([...a].reverse()));
  });
  it('skips a leading Thai vowel (เ แ โ ใ ไ) when choosing the initial', () => {
    expect(init(['กาแฟ เย็น'])).toEqual(['กย็']);
    expect(init(['เพลง ใบ ไข'])).toEqual(['พบข']);
    expect(init(['แมวป่า'])).toEqual(['มว']);
    expect(init(['โต๊ะ'])).toEqual(['ต๊ะ']);
    expect(init(['เ'])).toEqual(['เ']);
  });
  it('falls back to a placeholder for an empty name', () => {
    expect(init([''])).toEqual(['?']);
  });
});

describe('English labels', () => {
  const en = tFor('en');
  const enRows = fixtureDays(gwSample, owners, en, 'en').flatMap((d) => d.fixtures);
  const enById = (id: number) => enRows.find((r) => r.id === id)!;
  it('live label, bonus note and waiting status', () => {
    expect(enById(503).statusLabel).toBe('LIVE at 20:15');
    expect(statusView(enById(502), NOW, en).note).toBe('Bonus not confirmed');
    const f = enById(505);
    expect(statusView(f, new Date(new Date(f.ko).getTime() + 60_000), en).label).toBe('In play · awaiting update');
  });
  it('day labels use en-GB names', () => {
    const days = fixtureDays(gwSample, owners, en, 'en');
    expect(days.every((d) => /^[A-Z][a-z]{2} \d{1,2} [A-Z][a-z]{2}$/.test(d.label))).toBe(true);
  });
});
