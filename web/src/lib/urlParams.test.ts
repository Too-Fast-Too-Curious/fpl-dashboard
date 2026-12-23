import { describe, expect, it } from 'vitest';
import { applyUrlUpdate, gwCeiling, gwStep, parseDayParam, parseManagerParam, shouldDropManager, tabChange } from './urlParams';

describe('parseManagerParam', () => {
  it('accepts positive integers', () => {
    expect(parseManagerParam('1001')).toBe(1001);
  });
  it.each([null, '', '0', '-5', '12.5', '1e3', 'abc', '10 ', '99999999999999999999'])('rejects %s', (v) => {
    expect(parseManagerParam(v)).toBeNull();
  });
});

describe('applyUrlUpdate', () => {
  it('adds m and keeps the other params', () => {
    const qs = applyUrlUpdate('?gw=15&tab=season&view=gap', { m: 1001 });
    const p = new URLSearchParams(qs);
    expect(p.get('m')).toBe('1001');
    expect(p.get('gw')).toBe('15');
    expect(p.get('tab')).toBe('season');
    expect(p.get('view')).toBe('gap');
  });
  it('removes m with null and keeps the rest', () => {
    expect(applyUrlUpdate('?gw=15&m=1001&tab=week', { m: null })).toBe('gw=15&tab=week');
  });
  it('sets gw and tab together without dropping m', () => {
    const p = new URLSearchParams(applyUrlUpdate('?m=7', { gw: 3, tab: 'chart' }));
    expect(p.get('m')).toBe('7');
    expect(p.get('gw')).toBe('3');
    expect(p.get('tab')).toBe('chart');
  });
  it('works from an empty query string', () => {
    expect(applyUrlUpdate('', { gw: 2, m: 5 })).toBe('gw=2&m=5');
  });
});

describe('shouldDropManager', () => {
  it('drops an unknown manager id', () => {
    expect(shouldDropManager(999, [1, 2, 3])).toBe(true);
  });
  it('keeps a known id and an absent param', () => {
    expect(shouldDropManager(2, [1, 2, 3])).toBe(false);
    expect(shouldDropManager(null, [1, 2, 3])).toBe(false);
  });
  it('removing m keeps the other params', () => {
    expect(applyUrlUpdate('?gw=15&tab=chart&m=999', { m: null })).toBe('gw=15&tab=chart');
  });
});

describe('fixtures tab param', () => {
  it('keeps gw and m alongside tab=fixtures', () => {
    const p = new URLSearchParams(applyUrlUpdate('?gw=15&m=1001', { tab: 'fixtures' }));
    expect([p.get('gw'), p.get('m'), p.get('tab')]).toEqual(['15', '1001', 'fixtures']);
  });
});

describe('parseDayParam', () => {
  it.each(['all', 'tbd', '2026-12-13'])('accepts %s', (v) => {
    expect(parseDayParam(v)).toBe(v);
  });
  it.each([null, '', 'ALL', '2026-1-1', '2026-12-13x', '13/12/2026', 'x'])('rejects %j', (v) => {
    expect(parseDayParam(v)).toBeNull();
  });
});

describe('day param in the URL', () => {
  it('sets and removes day, keeping the others', () => {
    const p = new URLSearchParams(applyUrlUpdate('?gw=15&tab=fixtures', { day: '2026-12-13' }));
    expect([p.get('gw'), p.get('tab'), p.get('day')]).toEqual(['15', 'fixtures', '2026-12-13']);
    expect(applyUrlUpdate('?gw=15&tab=fixtures&day=all', { day: null })).toBe('gw=15&tab=fixtures');
  });
  it('a GW change with day null resets the day', () => {
    expect(applyUrlUpdate('?gw=15&tab=fixtures&day=all', { gw: 16, day: null })).toBe('gw=16&tab=fixtures');
  });
});

describe('future GW rules', () => {
  it('the ceiling is the last season GW only on the fixtures tab', () => {
    expect(gwCeiling(15, 'fixtures', 38)).toBe(38);
    expect(gwCeiling(15, 'week', 38)).toBe(15);
    expect(gwCeiling(15, 'chart', 38)).toBe(15);
  });
  it('stays at the current GW when the season calendar is missing, and never below it', () => {
    expect(gwCeiling(15, 'fixtures', null)).toBe(15);
    expect(gwCeiling(15, 'fixtures', 10)).toBe(15);
  });
  it('the ceiling is permissive (38) while the calendar loads on the fixtures tab', () => {
    expect(gwCeiling(15, 'fixtures', 'loading')).toBe(38);
    expect(gwCeiling(15, 'week', 'loading')).toBe(15);
  });
  it('leaving the fixtures tab from a future GW clamps to the current GW', () => {
    expect(tabChange('week', 20, 15)).toEqual({ tab: 'week', gw: 15 });
    expect(tabChange('season', 16, 15)).toEqual({ tab: 'season', gw: 15 });
  });
  it('does not touch gw otherwise', () => {
    expect(tabChange('week', 15, 15)).toEqual({ tab: 'week' });
  });
  it('the fixtures and bot tabs share a future GW', () => {
    expect(gwCeiling(15, 'bot', 16)).toBe(16);
    expect(tabChange('fixtures', 16, 15)).toEqual({ tab: 'fixtures', gw: 16 });
    expect(tabChange('bot', 16, 15)).toEqual({ tab: 'bot', gw: 16 });
    expect(gwStep(16, 15, 15, false, 'bot')).toEqual({ gw: 16, tab: 'bot', day: null });
    expect(gwStep(16, 15, 15, true, 'bot')).toEqual({ gw: 16, tab: 'fixtures', day: null });
  });
});

describe('gwStep', () => {
  it('into a future GW sets the fixtures tab and clears the day', () => {
    expect(gwStep(16, 15, 15, false)).toEqual({ gw: 16, tab: 'fixtures', day: null });
    expect(gwStep(16, 15, 15, true)).toEqual({ gw: 16, tab: 'fixtures', day: null });
  });
  it('desktop: back from a future GW to the current GW or earlier removes the tab', () => {
    expect(gwStep(15, 16, 15, true)).toEqual({ gw: 15, tab: null, day: null });
    expect(applyUrlUpdate('gw=16&tab=fixtures&lang=en', gwStep(15, 16, 15, true))).toBe('gw=15&lang=en');
  });
  it('mobile keeps the fixtures tab when stepping back', () => {
    expect(gwStep(15, 16, 15, false)).toEqual({ gw: 15, day: null });
  });
  it('within past GWs only the gw and day change', () => {
    expect(gwStep(14, 15, 15, true)).toEqual({ gw: 14, day: null });
  });
});
