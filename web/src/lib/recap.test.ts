import { describe, expect, it } from 'vitest';
import published from '../../../data/recap/2026.json';
import th from '../../../locales/web/th.json';
import { drawTitle, loadRecap, parseRecap, titleStats, TITLE_IDS } from './recap';

const strings = th.strings as Record<string, string>;
const recap = parseRecap(published)!;

describe('recap file', () => {
  it('has texts and three labelled numbers for every title', () => {
    const m = Object.values(recap.managers)[0]!;
    for (const id of TITLE_IDS) {
      for (const p of ['a', 'b', 'sub']) expect(strings[`recap.t.${id}.${p}`], `${id}.${p}`).toBeTruthy();
      const stats = titleStats(id, m, 8);
      expect(stats).toHaveLength(3);
      for (const [, label] of stats) expect(strings[`recap.s.${label}`], label).toBeTruthy();
    }
  });

  it('only uses titles the page knows', () => {
    for (const m of Object.values(recap.managers)) for (const id of m.titles) expect(TITLE_IDS).toContain(id);
  });

  it('is null when missing, broken or of another version', async () => {
    const answer = (body: string, status = 200) => async () => new Response(body, { status });
    expect(await loadRecap(undefined, answer('', 404))).toBeNull();
    expect(await loadRecap(undefined, answer('<!doctype html>'))).toBeNull();
    expect(await loadRecap(undefined, answer('{"schema_version":2,"managers":{}}'))).toBeNull();
    expect(await loadRecap(undefined, answer('{"schema_version":1,"managers":{}}'))).not.toBeNull();
  });
});

describe('drawTitle', () => {
  it('never repeats the shown title and can reach every other one', () => {
    for (const r of [0, 0.4, 0.99]) expect(drawTitle(4, 2, () => r)).not.toBe(2);
    expect([0, 0.5, 0.99].map((r) => drawTitle(4, 2, () => r)).sort()).toEqual([0, 1, 3]);
    expect(drawTitle(1, 0)).toBe(0);
  });
});
