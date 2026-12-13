import { describe, expect, it } from 'vitest';
import en from '../../../locales/web/en.json';
import ja from '../../../locales/web/ja.json';
import th from '../../../locales/web/th.json';

const slots = (s: string) => [...new Set([...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!))].sort();

const THAI = /[฀-๿]/;
/** Language names are written in their own script and are the same in every file. */
const LANG_NAMES = { 'header.lang_th': 'ไทย', 'header.lang_en': 'English', 'header.lang_ja': '日本語' };
const FILES = { th, en, ja } as const;

describe('web locale files', () => {
  it('declare schema_version 1 and their own locale', () => {
    for (const [code, file] of Object.entries(FILES)) {
      expect(file.schema_version, code).toBe(1);
      expect(file.locale, code).toBe(code);
    }
  });

  it('th, en and ja have exactly the same keys', () => {
    const keys = Object.keys(th.strings).sort();
    expect(Object.keys(en.strings).sort()).toEqual(keys);
    expect(Object.keys(ja.strings).sort()).toEqual(keys);
  });

  it('every key has the same {slots} in th, en and ja', () => {
    const t = th.strings as Record<string, string>;
    for (const other of [en.strings, ja.strings] as Record<string, string>[]) {
      const diff = Object.keys(t).filter((k) => JSON.stringify(slots(t[k]!)) !== JSON.stringify(slots(other[k] ?? '')));
      expect(diff).toEqual([]);
    }
  });

  it('has no empty strings and no Thai in en or ja (except the language names)', () => {
    for (const file of [en, ja]) {
      for (const [k, v] of Object.entries(file.strings)) {
        expect(v.trim(), k).not.toBe('');
        if (!(k in LANG_NAMES)) expect(THAI.test(v), `${file.locale} ${k}`).toBe(false);
      }
    }
    for (const [k, v] of Object.entries(th.strings)) expect(v.trim(), k).not.toBe('');
  });

  it('names every language in its own script, the same in every file', () => {
    for (const file of Object.values(FILES)) {
      const strings = file.strings as Record<string, string>;
      for (const [k, v] of Object.entries(LANG_NAMES)) expect(strings[k], `${file.locale} ${k}`).toBe(v);
    }
  });

  it('keeps the brand title the same in every file', () => {
    for (const file of [en, ja]) {
      expect(file.strings['app.default_title']).toBe(th.strings['app.default_title']);
      expect(file.strings['app.doc_title']).toBe(th.strings['app.doc_title']);
    }
  });

  it('keeps the zone names agreed for English', () => {
    expect(en.strings['zone.win']).toBe('Free coffee');
    expect(en.strings['zone.even']).toBe('Even');
    expect(en.strings['zone.lose']).toBe('Pay');
    expect(th.strings['zone.win']).toBe('กินฟรี');
  });
});
