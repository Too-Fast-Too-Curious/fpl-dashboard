// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RankedRow } from '../lib/league';
import { NO_SUPPORTERS } from '../lib/supporters';
import { gwSample } from '../lib/testdata/gwSample';
import { SquadSheet } from './SquadSheet';

const rowFor = (id: number): RankedRow =>
  ({ id, team_name: 'Team Alpha', player_name: 'Manager A', raw: 58, hit: 4, net: 54, rank: 1, zone: 'free' }) as unknown as RankedRow;

function renderSheet(id: number) {
  return render(<SquadSheet gw={15} row={rowFor(id)} supporters={NO_SUPPORTERS} onClose={() => {}} />);
}

beforeEach(() => {
  window.history.replaceState(null, '', '/fpl-dashboard/?gw=15');
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify(gwSample), { status: 200, headers: { 'content-type': 'application/json' } })),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const selectedTab = () => screen.getAllByRole('tab').find((t) => t.getAttribute('aria-selected') === 'true')?.textContent;

describe('SquadSheet tabs', () => {
  it('opens on the lineup tab by default', async () => {
    renderSheet(1001);
    await screen.findByRole('tablist');
    expect(selectedTab()).toBe('ไลน์อัพ');
    expect(document.querySelector('.lp-pitch')).not.toBeNull();
    expect(document.querySelector('.sq-bench')).toBeNull();
  });

  it('toggles aria-selected on click and shows the list', async () => {
    renderSheet(1001);
    fireEvent.click(await screen.findByRole('tab', { name: 'รายชื่อ' }));
    expect(selectedTab()).toBe('รายชื่อ');
    expect(document.querySelector('.lp-pitch')).toBeNull();
    expect(window.location.search).toContain('sv=list');
    fireEvent.click(screen.getByRole('tab', { name: 'ไลน์อัพ' }));
    expect(selectedTab()).toBe('ไลน์อัพ');
    expect(window.location.search).not.toContain('sv=');
  });

  it('moves with ArrowRight and ArrowLeft', async () => {
    renderSheet(1001);
    const lineup = await screen.findByRole('tab', { name: 'ไลน์อัพ' });
    fireEvent.keyDown(lineup, { key: 'ArrowRight' });
    expect(selectedTab()).toBe('รายชื่อ');
    fireEvent.keyDown(screen.getByRole('tab', { name: 'รายชื่อ' }), { key: 'ArrowLeft' });
    expect(selectedTab()).toBe('ไลน์อัพ');
  });

  it('puts the tabs before the transfers block', async () => {
    renderSheet(1001);
    const tabs = await screen.findByRole('tablist');
    const transfers = screen.getByLabelText('ทรานส์เฟอร์');
    expect(tabs.compareDocumentPosition(transfers) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe('LineupPitch', () => {
  it('renders the Triple Captain x3 on the captain', async () => {
    renderSheet(1001);
    await screen.findByRole('tablist');
    const cap = screen.getByLabelText(/Forward A.*กัปตัน ×3/);
    expect(cap.textContent).toContain('×3');
    expect(cap.textContent).toContain('39');
  });

  it('hides the bench row on Bench Boost and puts all 15 on the pitch', async () => {
    renderSheet(1003);
    await screen.findByRole('tablist');
    expect(document.querySelector('.lp-benchrow')).toBeNull();
    expect(document.querySelectorAll('.lp-pitch .lp-card')).toHaveLength(15);
    expect(screen.getByText('Bench Boost')).toBeTruthy();
  });

  it('shows the bench row with 4 players otherwise', async () => {
    renderSheet(1002);
    await screen.findByRole('tablist');
    expect(document.querySelectorAll('.lp-benchrow .lp-card')).toHaveLength(4);
    expect(document.querySelectorAll('.lp-pitch .lp-card')).toHaveLength(11);
  });

  it('names formation rows through the locale and marks them with data-pos', async () => {
    renderSheet(1002);
    await screen.findByRole('tablist');
    const lines = [...document.querySelectorAll('.lp-pitch .lp-line')];
    expect(lines.map((l) => l.getAttribute('data-pos'))).toEqual(['1', '2', '3', '4']);
    expect(lines.map((l) => l.getAttribute('aria-label'))).toEqual(['ผู้รักษาประตู', 'กองหลัง', 'กองกลาง', 'กองหน้า']);
  });
});

describe('points of players who have not played yet', () => {
  // EEE (team 5) has no fixture in the sample GW: Defender D has not played. Keeper Two played 0 minutes in a finished match.
  it('the list tab shows a named "-" for a blank-GW player and 0 for a finished 0-minute player', async () => {
    renderSheet(1002);
    fireEvent.click(await screen.findByRole('tab', { name: 'รายชื่อ' }));
    const item = (name: string) => [...document.querySelectorAll<HTMLElement>('.sq-p')].find((li) => li.textContent?.includes(name))!;
    const dd = item('Defender D').querySelector('.sq-pts')!;
    expect(dd.querySelector('[aria-hidden="true"]')!.textContent).toBe('-');
    expect(dd.querySelector('.sr-only')!.textContent).toBe('ยังไม่ได้ลงเล่น');
    expect(item('Keeper Two').querySelector('.sq-pts')!.textContent).toBe('0');
  });

  it('lineup cards show "-" and say not played yet in their name', async () => {
    renderSheet(1002);
    fireEvent.click(await screen.findByRole('tab', { name: 'ไลน์อัพ' }));
    const card = (name: string) => [...document.querySelectorAll<HTMLElement>('.lp-card')].find((li) => li.getAttribute('aria-label')?.startsWith(name))!;
    expect(card('Defender D').querySelector('.lp-pts')!.textContent).toBe('-');
    expect(card('Defender D').getAttribute('aria-label')).toContain('ยังไม่ได้ลงเล่น');
    expect(card('Keeper Two').querySelector('.lp-pts')!.textContent).toBe('0');
    expect(card('Keeper Two').getAttribute('aria-label')).toContain('0 แต้ม');
  });
});
