import { describe, expect, it } from 'vitest';
import { applyUrlUpdate, parseManagerParam } from './urlParams';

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
