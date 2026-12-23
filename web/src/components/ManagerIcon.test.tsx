// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Supporters } from '../lib/supporters';
import { ManagerFull, ManagerIcon } from './ManagerIcon';

const NONE: Supporters = { byManager: new Map() };
const files = Object.keys(import.meta.glob('../assets/managers/*.webp')).map((p) => p.split('/').pop()!);
const ids = files.filter((f) => !f.includes('-full')).map((f) => Number(f.replace('.webp', '')));

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('ManagerIcon', () => {
  it('has a large portrait for every small one', () => {
    expect(ids.length).toBeGreaterThan(0);
    expect(files.filter((f) => f.includes('-full')).sort()).toEqual(ids.map((id) => `${id}-full.webp`).sort());
  });

  it('shows the portrait at the requested size, hidden from screen readers', () => {
    const img = render(<ManagerIcon id={ids[0]!} supporters={NONE} size={28} />).container.querySelector('img')!;
    expect(img.getAttribute('src')).toContain(String(ids[0]));
    expect(img.getAttribute('width')).toBe('28');
    expect(img.getAttribute('alt')).toBe('');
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
