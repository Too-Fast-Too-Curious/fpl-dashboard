// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import published from '../../../data/recap/2026.json';
import type { LeagueData } from '../lib/league';
import { buildProfiles } from '../lib/profile';
import { parseRecap } from '../lib/recap';
import { NO_SUPPORTERS } from '../lib/supporters';
import { ProfileSheet } from './ProfileSheet';
import { RecapView } from './RecapView';

const recap = parseRecap(published)!;
const ids = Object.keys(recap.managers).map(Number);

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('RecapView', () => {
  it.each(ids)('shows every card of manager %i, with no text left unfilled', (id) => {
    render(<RecapView recap={recap} id={id} supporters={NO_SUPPORTERS} onClose={() => {}} />);
    expect(document.querySelectorAll('.rc-card')).toHaveLength(recap.managers[id]!.sold ? 10 : 9);
    expect(document.querySelector('.rc-root')!.textContent).not.toMatch(/\{\w+\}|recap\.|undefined|NaN/);
  });

  it('draws another title each time', () => {
    render(<RecapView recap={recap} id={ids[0]!} supporters={NO_SUPPORTERS} onClose={() => {}} />);
    const title = () => document.querySelector('.rc-words')!.textContent;
    for (let i = 0; i < 5; i++) {
      const before = title();
      fireEvent.click(screen.getByRole('button', { name: 'สุ่มฉายา' }));
      expect(title()).not.toBe(before);
    }
  });

  it('is open at once from a ?recap=1 link, and closing it says so', async () => {
    const id = ids[0]!;
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify(published)));
    const data: LeagueData = {
      league_name: 'Test', max_gw: 1, last_notified_gw: 1,
      managers: [{ id, team_name: 'Team', player_name: 'M', history: { '1': { raw: 5, hit: 0, net: 5, total: 5 } } }],
    };
    const onRecapSeen = vi.fn();
    render(<ProfileSheet profiles={buildProfiles(data)} id={id} gw={1} supporters={NO_SUPPORTERS} recapOpen onRecapSeen={onRecapSeen} onChange={() => {}} onSquad={() => {}} onClose={() => {}} />);
    await screen.findByRole('dialog', { name: /รีแคป 2026/ });
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(document.querySelector('.rc-root')).toBeNull();
    expect(onRecapSeen).toHaveBeenCalledOnce();
  });

  it('opens from the profile, and Escape closes only the recap', async () => {
    const id = ids[0]!;
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify(published)));
    const data: LeagueData = {
      league_name: 'Test', max_gw: 1, last_notified_gw: 1,
      managers: [{ id, team_name: 'Team', player_name: 'M', history: { '1': { raw: 5, hit: 0, net: 5, total: 5 } } }],
    };
    const onClose = vi.fn();
    render(<ProfileSheet profiles={buildProfiles(data)} id={id} gw={1} supporters={NO_SUPPORTERS} onChange={() => {}} onSquad={() => {}} onClose={onClose} />);
    fireEvent.click(await screen.findByRole('button', { name: /ดูรีแคป 2026/ }));
    await screen.findByRole('dialog', { name: /รีแคป 2026/ });
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(document.querySelector('.rc-root')).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
  });
});
