import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { PlImage } from '../components/PlImage';
import { badgeUrl, photoUrl, PL_ASSETS } from './plAssets';

describe('plAssets', () => {
  it('builds the exact premierleague.com URLs', () => {
    expect(photoUrl(123456)).toBe('https://resources.premierleague.com/premierleague25/photos/players/40x40/123456.png');
    expect(badgeUrl(3)).toBe('https://resources.premierleague.com/premierleague/badges/50/t3.png');
  });
  it('is on by default', () => {
    expect(PL_ASSETS).toBe(true);
  });
});

describe('PlImage', () => {
  const fb = createElement('span', { className: 'fb' }, 'fallback');
  it('renders a lazy, no-referrer img with explicit size and empty alt', () => {
    const html = renderToStaticMarkup(createElement(PlImage, { kind: 'photo', code: 123456, fallback: fb }));
    expect(html).toContain('src="https://resources.premierleague.com/premierleague25/photos/players/40x40/123456.png"');
    expect(html).toContain('loading="lazy"');
    expect(html).toMatch(/referrerPolicy="no-referrer"/i);
    expect(html).toContain('alt=""');
    expect(html).toContain('width="40"');
    expect(html).toContain('height="40"');
  });
  it('uses the badge URL for kind badge', () => {
    const html = renderToStaticMarkup(createElement(PlImage, { kind: 'badge', code: 3, fallback: fb }));
    expect(html).toContain('badges/50/t3.png');
  });
  it('renders the fallback when the code is missing', () => {
    const html = renderToStaticMarkup(createElement(PlImage, { kind: 'photo', code: null, fallback: fb }));
    expect(html).toBe('<span class="fb">fallback</span>');
  });
});
