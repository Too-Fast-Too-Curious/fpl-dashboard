import { describe, expect, it } from 'vitest';
import en from '../../../locales/web/en.json';
import th from '../../../locales/web/th.json';

const slots = (s: string) => [...new Set([...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!))].sort();

describe('web locale files', () => {
  it('declare schema_version 1 and their own locale', () => {
    expect(th.schema_version).toBe(1);
    expect(en.schema_version).toBe(1);
    expect(th.locale).toBe('th');
    expect(en.locale).toBe('en');
  });

  it('th and en have exactly the same keys', () => {
    expect(Object.keys(en.strings).sort()).toEqual(Object.keys(th.strings).sort());
  });

  it('every key has the same {slots} in th and en', () => {
    const t = th.strings as Record<string, string>;
    const e = en.strings as Record<string, string>;
    const diff = Object.keys(t).filter((k) => JSON.stringify(slots(t[k]!)) !== JSON.stringify(slots(e[k] ?? '')));
    expect(diff).toEqual([]);
  });

  it('has no empty strings and no Thai in en (except the language names)', () => {
    for (const [k, v] of Object.entries(en.strings)) {
      expect(v.trim(), k).not.toBe('');
      if (k !== 'header.lang_th') expect(/[฀-๿]/.test(v), k).toBe(false);
    }
    for (const [k, v] of Object.entries(th.strings)) expect(v.trim(), k).not.toBe('');
  });

  it('keeps the zone names agreed for English', () => {
    expect(en.strings['zone.win']).toBe('Free coffee');
    expect(en.strings['zone.even']).toBe('Even');
    expect(en.strings['zone.lose']).toBe('Pay');
    expect(th.strings['zone.win']).toBe('กินฟรี');
  });
});
