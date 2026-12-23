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

  describe('share button', () => {
    const url = `${window.location.origin}${window.location.pathname}?p=101`;
    const tap = () => fireEvent.click(screen.getByRole('button', { name: 'แชร์โปรไฟล์ Team 101' }));

    it('opens the system share sheet with the profile link', () => {
      const share = vi.fn(async () => {});
      vi.stubGlobal('navigator', { share });
      open(101);
      tap();
      expect(share).toHaveBeenCalledWith({ title: 'Team 101', url });
    });

    it('copies the link and says so where there is no share sheet', async () => {
      const writeText = vi.fn(async () => {});
      vi.stubGlobal('navigator', { clipboard: { writeText } });
      open(101);
      tap();
      expect(await screen.findByText('คัดลอกลิงก์แล้ว')).toBeTruthy();
      expect(writeText).toHaveBeenCalledWith(url);
    });

    it('does not copy when the user closes the share sheet', async () => {
      const writeText = vi.fn(async () => {});
      const share = vi.fn(async () => {
        throw new DOMException('closed', 'AbortError');
      });
      vi.stubGlobal('navigator', { share, clipboard: { writeText } });
      open(101);
      tap();
      await vi.waitFor(() => expect(share).toHaveBeenCalled());
      await Promise.resolve();
      expect(writeText).not.toHaveBeenCalled();
    });
  });
});
