// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { GwFile } from '../lib/gwFile';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RankedRow } from '../lib/league';
import { NO_SUPPORTERS } from '../lib/supporters';
import { gwSample } from '../lib/testdata/gwSample';
import { SquadSheet } from './SquadSheet';

const rowFor = (id: number): RankedRow =>
  ({ id, team_name: 'Team Alpha', player_name: 'Manager A', raw: 58, hit: 4, net: 54, rank: 1, zone: 'free' }) as unknown as RankedRow;

function renderSheet(id: number, onClose: () => void = () => {}) {
  return render(<SquadSheet gw={15} row={rowFor(id)} supporters={NO_SUPPORTERS} onClose={onClose} />);
}

function serve(file: GwFile) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify(file), { status: 200, headers: { 'content-type': 'application/json' } })),
  );
}

beforeEach(() => {
  window.history.replaceState(null, '', '/fpl-dashboard/?gw=15');
  serve(gwSample);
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
    const card = (name: string) => [...document.querySelectorAll<HTMLElement>('.lp-btn')].find((b) => b.getAttribute('aria-label')?.startsWith(name))!;
    expect(card('Defender D').querySelector('.lp-pts')!.textContent).toBe('-');
    expect(card('Defender D').getAttribute('aria-label')).toContain('ยังไม่ได้ลงเล่น');
    expect(card('Keeper Two').querySelector('.lp-pts')!.textContent).toBe('0');
    expect(card('Keeper Two').getAttribute('aria-label')).toContain('0 แต้ม');
  });
});

describe('player detail', () => {
  /** gwSample plus the bot breakdown for Forward A (BBB, away at AAA in 501; home to CCC in 505, not started). */
  function withExp(): GwFile {
    const file: GwFile = structuredClone(gwSample);
    const p = file.players.find((x) => x.el === 9031)!;
    p.exp = [{ fx: 501, s: [['minutes', 90, 2], ['goals_scored', 2, 8], ['bonus', 3, 3]] }];
    return file;
  }
  const dialog = () => screen.getByRole('dialog', { name: 'Forward A' });

  it('opens from a lineup card with fixtures, minutes, breakdown and the captain multiplier', async () => {
    serve(withExp());
    renderSheet(1001);
    await screen.findByRole('tablist');
    const opener = screen.getByLabelText(/^Forward A/);
    opener.focus();
    fireEvent.click(opener);
    const d = within(dialog());
    expect(dialog().querySelector('.pd-sub')!.textContent).toBe('BBB · FWD');
    expect(d.getByText(/พบ AAA/)).toBeTruthy();
    expect(d.getByText('AAA 1–2 BBB')).toBeTruthy();
    expect(d.getByText('90 นาที')).toBeTruthy();
    expect(d.getByRole('rowheader', { name: 'ประตู' }).parentElement!.textContent).toContain('28');
    expect(d.getByRole('rowheader', { name: 'โบนัส' })).toBeTruthy();
    expect(d.getByText(/พบ CCC/)).toBeTruthy();
    expect(d.getByText(/ยังไม่เตะ/)).toBeTruthy();
    expect(d.getByText(/ปลอกแขน ×3/).parentElement!.textContent).toContain('39');
    expect(d.queryByText(/ไม่มีรายละเอียดแต้มแบบเต็ม/)).toBeNull();
    expect(document.querySelector<HTMLElement>('.sq-root')!.inert).toBe(true);
  });

  it('Escape closes only the detail and focus returns to the card', async () => {
    const onClose = vi.fn();
    serve(withExp());
    renderSheet(1001, onClose);
    await screen.findByRole('tablist');
    const opener = screen.getByLabelText(/^Forward A/);
    opener.focus();
    fireEvent.click(opener);
    expect(document.activeElement).toBe(within(dialog()).getByRole('button', { name: 'ปิด' }));
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Forward A' })).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(opener);
    expect(document.querySelector<HTMLElement>('.sq-root')!.inert).toBe(false);
  });

  it('opens from the list view; the close button and the backdrop close it', async () => {
    renderSheet(1002);
    fireEvent.click(await screen.findByRole('tab', { name: 'รายชื่อ' }));
    const row = [...document.querySelectorAll<HTMLElement>('button.sq-p')].find((b) => b.textContent?.includes('Forward A'))!;
    fireEvent.click(row);
    fireEvent.click(within(dialog()).getByRole('button', { name: 'ปิด' }));
    expect(screen.queryByRole('dialog', { name: 'Forward A' })).toBeNull();
    fireEvent.click(row);
    fireEvent.click(screen.getByTestId('pd-backdrop'));
    expect(screen.queryByRole('dialog', { name: 'Forward A' })).toBeNull();
  });

  it('falls back to fixture stats with a note for an older GW file without exp', async () => {
    renderSheet(1002);
    fireEvent.click(await screen.findByRole('tab', { name: 'ไลน์อัพ' }));
    fireEvent.click(screen.getByLabelText(/^Forward A/));
    const d = within(dialog());
    expect(d.getByText(/ไม่มีรายละเอียดแต้มแบบเต็ม/)).toBeTruthy();
    expect(d.getByRole('rowheader', { name: 'ประตู' }).parentElement!.textContent).toBe('ประตู2');
    expect(d.getByText('90 นาที')).toBeTruthy();
  });

  it('says not counted for a bench player and - for a blank-GW player', async () => {
    renderSheet(1002);
    fireEvent.click(await screen.findByRole('tab', { name: 'ไลน์อัพ' }));
    fireEvent.click(screen.getByLabelText(/^Midfielder E/));
    expect(within(screen.getByRole('dialog', { name: 'Midfielder E' })).getByText(/ม้านั่งสำรอง/)).toBeTruthy();
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    fireEvent.click(screen.getByLabelText(/^Defender D/));
    const d = within(screen.getByRole('dialog', { name: 'Defender D' }));
    expect(d.getByText('ไม่มีแข่งใน GW นี้')).toBeTruthy();
  });
});
