// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LeagueData } from '../lib/league';
import { buildProfiles } from '../lib/profile';
import { NO_SUPPORTERS } from '../lib/supporters';
import { ProfileSheet } from './ProfileSheet';

const rec = (net: number, total: number) => ({ raw: net, hit: 0, net, total });
const data: LeagueData = {
  league_name: 'Test',
  max_gw: 2,
  last_notified_gw: 2,
  managers: [101, 102, 103].map((id, i) => ({
    id,
    team_name: `Team ${id}`,
    player_name: `Manager ${id}`,
    history: { '1': rec(60 - i, 60 - i), '2': rec(50 - i, 110 - 2 * i) },
  })),
};

function open(id: number) {
  const on = { onChange: vi.fn(), onSquad: vi.fn(), onClose: vi.fn() };
  render(<ProfileSheet profiles={buildProfiles(data)} id={id} gw={2} supporters={NO_SUPPORTERS} {...on} />);
  return on;
}
beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('ProfileSheet', () => {
  it('names the manager and shows the season total', () => {
    open(101);
    expect(screen.getByRole('dialog', { name: 'Team 101' })).toBeTruthy();
    expect(document.querySelector('.pf-pts')?.textContent).toContain('110');
    expect(document.querySelector('.pf-stats')?.textContent).not.toContain('-0');
  });

  it('moves to the next and previous manager and wraps around', () => {
    const on = open(101);
    fireEvent.click(screen.getByRole('button', { name: 'คนถัดไป' }));
    fireEvent.click(screen.getByRole('button', { name: 'คนก่อนหน้า' }));
    expect(on.onChange.mock.calls).toEqual([[102], [103]]);
  });

  it('opens the squad and closes on Escape', () => {
    const on = open(102);
    fireEvent.click(screen.getByRole('button', { name: 'ดูทีม GW2' }));
    expect(on.onSquad).toHaveBeenCalledWith(102);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(on.onClose).toHaveBeenCalled();
  });

  it('shows the latest week first and another one when its bar is tapped', () => {
    open(101);
    const detail = () => document.querySelector('.pf-detail')?.textContent;
    expect(detail()).toContain('GW2: 50');
    fireEvent.click(screen.getByRole('button', { name: /^GW1: 60/ }));
    expect(detail()).toContain('GW1: 60');
  });
});
