import { describe, expect, it } from 'vitest';
import { clubFor, HAIR_COLORS, lookFor, NO_SUPPORTERS, parseSupporters, SKIN_TONES } from './supporters';

// Synthetic ids only.
const valid = {
  schema_version: 1,
  clubs: { AAA: { name: 'Alpha FC' }, BBB: { name: 'Bravo United' } },
  managers: { '101': 'AAA', '102': 'BBB', '103': 'CCC' },
};

describe('parseSupporters', () => {
  it('maps manager ids to clubs with names', () => {
    const s = parseSupporters(valid);
    expect(clubFor(s, 101)).toEqual({ code: 'AAA', name: 'Alpha FC' });
    expect(clubFor(s, 102)).toEqual({ code: 'BBB', name: 'Bravo United' });
    expect(clubFor(s, 999)).toBeNull();
  });

  it('keeps a code missing from clubs, using the code as its name', () => {
    expect(clubFor(parseSupporters(valid), 103)).toEqual({ code: 'CCC', name: 'CCC' });
  });

  it('returns no supporters for wrong shapes or schema versions', () => {
    for (const bad of [null, 'x', 42, [], {}, { schema_version: 2, managers: {} }, { schema_version: 1, managers: [] }]) {
      expect(parseSupporters(bad)).toBe(NO_SUPPORTERS);
    }
  });

  it('drops untrusted codes and ids', () => {
    const s = parseSupporters({
      schema_version: 1,
      clubs: { AAA: { name: 'Alpha FC' }, '<b>': { name: 'x' } },
      managers: {
        '1': 'liv',
        '2': 'AAAA',
        '3': '<b>',
        '4': '<script>',
        '5': 42,
        abc: 'AAA',
        '-6': 'AAA',
        '07': 'AAA',
        '8': 'AAA',
      },
    });
    expect([...s.byManager.keys()]).toEqual([8]);
  });

  it('ignores non-string or blank names, trims and caps them, and ignores inherited keys', () => {
    const s = parseSupporters({
      schema_version: 1,
      clubs: { AAA: { name: 5 }, BBB: { name: '   ' }, CCC: { name: `  ${'x'.repeat(80)} ` } },
      managers: { '1': 'AAA', '2': 'BBB', '3': 'CCC', '4': 'TOS' },
    });
    expect(clubFor(s, 1)?.name).toBe('AAA');
    expect(clubFor(s, 2)?.name).toBe('BBB');
    expect(clubFor(s, 3)?.name).toHaveLength(40);
    expect(clubFor(s, 4)).toEqual({ code: 'TOS', name: 'TOS' });
  });
});

describe('object form, skin and hair', () => {
  it('accepts the object form and the string form in one file', () => {
    const s = parseSupporters({
      schema_version: 1,
      clubs: { AAA: { name: 'Alpha FC' } },
      managers: { '1': { club: 'AAA', skin: '#E0AC69', hair: '#2b1b10' }, '2': 'AAA', '3': { club: 'aaa' }, '4': {} },
    });
    expect(s.byManager.get(1)).toEqual({ club: { code: 'AAA', name: 'Alpha FC' }, skin: '#E0AC69', hair: '#2b1b10', hairStyle: null });
    expect(s.byManager.get(2)).toEqual({ club: { code: 'AAA', name: 'Alpha FC' }, skin: null, hair: null, hairStyle: null });
    expect(s.byManager.has(3)).toBe(false);
    expect(s.byManager.has(4)).toBe(false);
    expect(lookFor(s, 1)).toEqual({ skin: '#E0AC69', hair: '#2b1b10' });
  });

  it('drops invalid colors and falls back deterministically from the id', () => {
    const s = parseSupporters({
      schema_version: 1,
      managers: { '9': { club: 'AAA', skin: 'red', hair: 'url(#x)' }, '10': { club: 'AAA', skin: '#FFF', hair: '#12345G' } },
    });
    expect(s.byManager.get(9)).toMatchObject({ skin: null, hair: null });
    expect(s.byManager.get(10)).toMatchObject({ skin: null, hair: null });
    // id 9: skin 9 % 4 = 1, hair floor(9 / 4) % 4 = 2
    expect(lookFor(s, 9)).toEqual({ skin: SKIN_TONES[1], hair: HAIR_COLORS[2] });
    expect(lookFor(s, 9)).toEqual(lookFor(s, 9));
  });

  it('gives managers without an entry a fallback look and no club', () => {
    expect(lookFor(NO_SUPPORTERS, 0)).toEqual({ skin: SKIN_TONES[0], hair: HAIR_COLORS[0] });
    expect(lookFor(NO_SUPPORTERS, 7)).toEqual({ skin: SKIN_TONES[3], hair: HAIR_COLORS[1] });
    expect(clubFor(NO_SUPPORTERS, 7)).toBeNull();
    const looks = new Set([1, 2, 3, 4, 5, 6, 7, 8].map((id) => JSON.stringify(lookFor(NO_SUPPORTERS, id))));
    expect(looks.size).toBe(8);
  });
});

describe('hair_style', () => {
  it('accepts spiky, curly and short and puts it on the look', () => {
    const s = parseSupporters({
      schema_version: 1,
      managers: {
        '1': { club: 'AAA', hair_style: 'spiky' },
        '2': { club: 'AAA', hair_style: 'curly', hair: '#2b1b10' },
        '3': { club: 'AAA', hair_style: 'short' },
      },
    });
    expect(lookFor(s, 1).hairStyle).toBe('spiky');
    expect(lookFor(s, 2)).toMatchObject({ hair: '#2b1b10', hairStyle: 'curly' });
    expect(lookFor(s, 3).hairStyle).toBe('short');
  });

  it('drops unknown or non-string styles and leaves the look without one (today\'s short cap)', () => {
    const s = parseSupporters({
      schema_version: 1,
      managers: {
        '1': { club: 'AAA', hair_style: 'mohawk' },
        '2': { club: 'AAA', hair_style: 'SPIKY' },
        '3': { club: 'AAA', hair_style: 3 },
        '4': { club: 'AAA', hair_style: 'toString' },
      },
    });
    for (const id of [1, 2, 3, 4]) {
      expect(s.byManager.get(id)?.hairStyle).toBeNull();
      expect(lookFor(s, id)).not.toHaveProperty('hairStyle');
    }
    expect(lookFor(NO_SUPPORTERS, 5)).not.toHaveProperty('hairStyle');
  });

  it('ignores other unknown fields', () => {
    const s = parseSupporters({ schema_version: 1, managers: { '1': { club: 'AAA', nickname: 'x', stripes: '#000000' } } });
    expect(s.byManager.get(1)).toEqual({ club: { code: 'AAA', name: 'AAA' }, skin: null, hair: null, hairStyle: null });
  });
});

describe('repo-shaped file', () => {
  // Synthetic ids and names, same shape as data/supporters.json.
  const file = JSON.stringify({
    schema_version: 1,
    clubs: { AAA: { name: 'Alpha FC' }, BBB: { name: 'Bravo United' }, CCC: { name: 'Charlie Town' } },
    managers: { '101': 'AAA', '102': 'AAA', '103': 'AAA', '104': 'AAA', '105': 'AAA', '106': 'BBB', '107': 'BBB', '108': 'CCC' },
  });

  it('parses a repo-shaped file into 8 managers', () => {
    const s = parseSupporters(JSON.parse(file));
    expect(s.byManager.size).toBe(8);
    expect(clubFor(s, 108)).toEqual({ code: 'CCC', name: 'Charlie Town' });
  });

  it('returns empty without throwing for a non-JSON string or an empty object', () => {
    expect(parseSupporters('not json')).toBe(NO_SUPPORTERS);
    expect(parseSupporters({})).toBe(NO_SUPPORTERS);
  });
});
