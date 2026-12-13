import { describe, expect, it } from 'vitest';
import { dataUrl } from './paths';

describe('dataUrl', () => {
  it('joins base and path with exactly one slash', () => {
    expect(dataUrl('data/supporters.json', '/fpl-dashboard/')).toBe('/fpl-dashboard/data/supporters.json');
    expect(dataUrl('/data/supporters.json', '/fpl-dashboard/')).toBe('/fpl-dashboard/data/supporters.json');
    expect(dataUrl('data/league.json', '/fpl-dashboard')).toBe('/fpl-dashboard/data/league.json');
    expect(dataUrl('//data/league.json', '/')).toBe('/data/league.json');
  });
});
