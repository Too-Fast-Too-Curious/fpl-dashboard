// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Supporters } from '../lib/supporters';
import { ManagerFull, ManagerIcon } from './ManagerIcon';

const NONE: Supporters = { byManager: new Map() };
const files = Object.keys(import.meta.glob('../assets/managers/*.webp')).map((p) => p.split('/').pop()!);
const ids = files.filter((f) => !f.includes('-')).map((f) => Number(f.replace('.webp', '')));

function stubReducedMotion(reduce: boolean) {
  vi.stubGlobal('matchMedia', () => ({ matches: reduce, addEventListener: () => {}, removeEventListener: () => {} }));
}

beforeEach(() => stubReducedMotion(false));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('ManagerIcon', () => {
  it('has a large portrait for every small one', () => {
    expect(ids.length).toBeGreaterThan(0);
    expect(files.filter((f) => f.includes('-full')).sort()).toEqual(ids.map((id) => `${id}-full.webp`).sort());
  });

  it('has a JPEG for the LINE card, which cannot show WebP, for every portrait', () => {
    const line = Object.keys(import.meta.glob('../../public/line/*.jpg')).map((p) => p.split('/').pop()!);
    expect(line.sort()).toEqual(ids.map((id) => `${id}.jpg`).sort());
  });

  it('shows the portrait at the requested size, hidden from screen readers', () => {
    const img = render(<ManagerIcon id={ids[0]!} supporters={NONE} size={28} />).container.querySelector('img')!;
    expect(img.getAttribute('src')).toContain(String(ids[0]));
    expect(img.getAttribute('width')).toBe('28');
    expect(img.getAttribute('alt')).toBe('');
  });

  it('has a coffee animation for every portrait', () => {
    expect(files.filter((f) => f.includes('-coffee')).sort()).toEqual(ids.map((id) => `${id}-coffee.webp`).sort());
  });

  it('shows the coffee animation as an image, so nothing can block autoplay', () => {
    const { container } = render(<ManagerFull id={ids[0]!} supporters={NONE} />);
    expect(container.querySelector('video')).toBeNull();
    expect(container.querySelector('img')!.getAttribute('src')).toContain(`${ids[0]}-coffee`);
  });

  it('shows the still portrait behind the animation while it downloads', () => {
    const img = render(<ManagerFull id={ids[0]!} supporters={NONE} />).container.querySelector('img')!;
    expect(img.style.backgroundImage).toContain(`${ids[0]}-full`);
  });

  it('shows only the still portrait under prefers-reduced-motion', () => {
    stubReducedMotion(true);
    const { container } = render(<ManagerFull id={ids[0]!} supporters={NONE} />);
    expect(container.querySelector('img')!.getAttribute('src')).toContain(`${ids[0]}-full`);
  });

  it('keeps the cartoon for a manager without a portrait', () => {
    for (const el of [<ManagerIcon id={1} supporters={NONE} />, <ManagerFull id={1} supporters={NONE} />]) {
      const { container } = render(el);
      expect(container.querySelector('img')).toBeNull();
      expect(container.querySelector('svg')).not.toBeNull();
      cleanup();
    }
  });
});
