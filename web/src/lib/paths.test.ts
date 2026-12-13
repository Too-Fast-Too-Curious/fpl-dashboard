import { describe, expect, it } from 'vitest';
import { dataUrl } from './paths';

describe('dataUrl', () => {
  it('joins base and path with exactly one slash', () => {
    expect(dataUrl('data/supporters.json', '/fpl-dashboard/')).toBe('/fpl-dashboard/data/supporters.json');
    expect(dataUrl('/data/supporters.json', '/fpl-dashboard/')).toBe('/fpl-dashboard/data/supporters.json');
    expect(dataUrl('data.json', '/fpl-dashboard')).toBe('/fpl-dashboard/data.json');
    expect(dataUrl('//data.json', '/')).toBe('/data.json');
  });
});
