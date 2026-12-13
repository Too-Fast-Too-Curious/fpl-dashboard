// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CartoonDefs, figureClass, figureVars, hairPath, HAIR_PATHS, PlayerAvatar, PlayerFull } from './PlayerAvatar';
import { kitFor, NEUTRAL_KIT, type Kit } from './kits';

const LOOK = { skin: '#E0AC69', hair: '#2B1B10' };

// 'STR' is a synthetic striped kit; every other code goes to the real kitFor.
vi.mock('./kits', async (orig) => {
  const m = await orig<typeof import('./kits')>();
  return { ...m, kitFor: (c: string | null | undefined) => (c === 'STR' ? { ...m.NEUTRAL_KIT, stripes: '#141414' } : m.kitFor(c)) };
});

function stubReducedMotion(reduce: boolean) {
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: reduce && q.includes('reduce'),
    media: q,
    addEventListener() {},
    removeEventListener() {},
  }));
}

beforeEach(() => stubReducedMotion(false));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('kit selection', () => {
  it('maps known codes and falls back to the neutral kit', () => {
    expect(kitFor('LIV').kit).toBe('#C8102E');
    for (const c of [null, undefined, 'XYZ', 'toString', 'liv']) expect(kitFor(c)).toBe(NEUTRAL_KIT);
  });

  it('sets kit, skin and hair variables, and --stripes only for striped kits', () => {
    const v = figureVars(kitFor('MUN'), LOOK) as Record<string, string>;
    expect(v).toMatchObject({ '--kit': '#DA291C', '--shorts': '#FFFFFF', '--skin': '#E0AC69', '--hair': '#2B1B10' });
    expect(v).not.toHaveProperty('--stripes');
    const striped: Kit = { ...NEUTRAL_KIT, stripes: '#141414' };
    expect(figureVars(striped, LOOK)).toHaveProperty('--stripes', '#141414');
  });
});

describe('hair selection', () => {
  it('uses the style path, else the short cap', () => {
    expect(hairPath('spiky')).toBe(HAIR_PATHS.spiky);
    expect(hairPath('curly')).toBe(HAIR_PATHS.curly);
    expect(hairPath(undefined)).toBe(HAIR_PATHS.short);
    expect(hairPath('toString' as never)).toBe(HAIR_PATHS.short);
  });

  it('draws the chosen hair on both figures', () => {
    const { container } = render(
      <>
        <PlayerAvatar code="LIV" look={{ ...LOOK, hairStyle: 'curly' }} />
        <PlayerFull code="LIV" look={{ ...LOOK, hairStyle: 'curly' }} />
      </>,
    );
    expect(container.querySelectorAll(`path[d="${HAIR_PATHS.curly}"]`)).toHaveLength(4); // base + shading, x2
  });
});

describe('reduced motion', () => {
  it('drops the cheer class under prefers-reduced-motion', () => {
    expect(figureClass(true)).not.toContain('p3-cheer');
    expect(figureClass(false)).toContain('p3-cheer');
  });

  it('renders the hero static when the user prefers reduced motion', () => {
    stubReducedMotion(true);
    const { container } = render(<PlayerFull code="ARS" look={LOOK} />);
    expect(container.querySelector('svg')!.getAttribute('class')).not.toContain('p3-cheer');
  });

  it('renders the cheer otherwise', () => {
    const { container } = render(<PlayerFull code="ARS" look={LOOK} />);
    expect(container.querySelector('svg')!.getAttribute('class')).toContain('p3-cheer');
  });
});

describe('faces', () => {
  it('uses a closed smile on the bust and an open mouth on the hero', () => {
    const bust = render(<PlayerAvatar code={null} look={LOOK} />).container;
    expect(bust.querySelector('path[fill="#4a0f14"]')).toBeNull();
    expect(bust.querySelector('path[stroke="#4a0f14"]')).not.toBeNull();
    cleanup();
    const hero = render(<PlayerFull code={null} look={LOOK} />).container;
    expect(hero.querySelector('path[fill="#4a0f14"]')).not.toBeNull();
  });
});

describe('small avatar detail', () => {
  it('renders a lighter head on the bust than on the hero', () => {
    const bust = render(<PlayerAvatar code="LIV" look={LOOK} />).container.querySelector('.p3-head')!;
    const hero = render(<PlayerFull code="LIV" look={LOOK} />).container.querySelector('.p3-head')!;
    const shapes = (g: Element) => g.querySelectorAll('circle, ellipse, path, rect').length;
    expect(shapes(bust)).toBeLessThan(shapes(hero) * 0.6);
    // Hero-only detail: rim light, blush, eyelid shade, gradient iris.
    for (const sel of ['.p3-rim', '[fill^="url(#p3-blush)"]', '[fill^="url(#p3-lid)"]', '[fill^="url(#p3-iris)"]']) {
      expect(hero.querySelector(sel), sel).not.toBeNull();
      expect(bust.querySelector(sel), sel).toBeNull();
    }
  });
});

describe('fallback without shared defs', () => {
  it('keeps flat base fills, and every shading url has a fallback paint', () => {
    const { container } = render(
      <>
        <PlayerAvatar code="LIV" look={LOOK} />
        <PlayerFull code="LIV" look={LOOK} />
      </>,
    );
    expect(document.querySelector('[id^="p3-"]')).toBeNull();
    for (const v of ['--kit', '--skin', '--hair', '--shorts', '--socks', '--sleeve']) {
      expect(container.querySelector(`[fill="var(${v})"]`), v).not.toBeNull();
    }
    const urls = [...container.querySelectorAll('[fill]')].map((e) => e.getAttribute('fill')!).filter((f) => f.startsWith('url('));
    expect(urls.length).toBeGreaterThan(10);
    for (const f of urls) expect(f).toMatch(/^url\(#p3-[a-z]+\) (none|#[0-9a-f]{3,6})$/);
  });

  it('defines every referenced id once in CartoonDefs', () => {
    const { container } = render(
      <>
        <CartoonDefs />
        <PlayerAvatar code="LIV" look={LOOK} />
        <PlayerFull code="LIV" look={LOOK} />
      </>,
    );
    const html = container.innerHTML;
    const refs = new Set([...html.matchAll(/url\(#(p3-[a-z]+)\)/g)].map((m) => m[1]!));
    for (const id of refs) expect(container.querySelectorAll(`#${id}`), id).toHaveLength(1);
    const defs = container.querySelector('svg')!;
    expect(defs.getAttribute('style')).not.toContain('display');
  });

  it('draws stripes only for a striped kit, without a clipPath that needs the defs', () => {
    const plain = render(<PlayerAvatar code="LIV" look={LOOK} />).container;
    expect(plain.querySelector('.p3-stripes')).toBeNull();
    cleanup();
    const { container } = render(
      <>
        <PlayerAvatar code="STR" look={LOOK} />
        <PlayerFull code="STR" look={LOOK} />
      </>,
    );
    const stripes = container.querySelectorAll('.p3-stripes');
    expect(stripes).toHaveLength(2);
    for (const el of stripes) {
      expect(el.getAttribute('stroke')).toBe('var(--stripes)');
      expect(el.hasAttribute('clip-path')).toBe(false);
    }
    expect((container.querySelector('svg') as SVGElement).style.getPropertyValue('--stripes')).toBe('#141414');
    // The middle hero stripe stops inside the torso hem (about y 106.5 at x 61).
    expect(stripes[1]!.getAttribute('d')).toContain('M61 75v31M');
  });
});
