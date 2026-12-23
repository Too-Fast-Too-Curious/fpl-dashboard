import { describe, expect, it } from 'vitest';
import versionFile from '../../../VERSION?raw';
import { APP_VERSION, RELEASE_URL } from './version';

describe('version', () => {
  it('comes from the repo VERSION file', () => {
    expect(APP_VERSION).toBe(versionFile.trim());
    expect(RELEASE_URL).toBe(`https://github.com/Too-Fast-Too-Curious/fpl-dashboard/releases/tag/v${APP_VERSION}`);
  });
});
