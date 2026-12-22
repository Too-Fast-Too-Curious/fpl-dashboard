// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseSeasonCalendar, type SeasonCalendarState } from '../lib/fixturesSeason';
import { gwSample } from '../lib/testdata/gwSample';
import { FixturesTab } from './FixturesTab';

const managers = [{ id: 1001, team_name: 'Team Alpha' }];
const supporters = { byManager: new Map() };
const calendar = parseSeasonCalendar(
  {
    schema_version: 1,
    fixtures: [
      { id: 90, gw: 16, ko: '2026-12-19T12:30:00Z', home: 1, away: 2 },
      { id: 91, gw: 16, ko: '2026-12-20T14:00:00Z', home: 2, away: 1 },
      { id: 92, gw: 16, ko: null, home: 1, away: 2 },
    ],
  },
  { schema_version: 1, teams: [{ id: 1, short: 'ARS', name: 'Arsenal', code: 3 }, { id: 2, short: 'AVL', name: 'Aston Villa', code: 7 }] },
)!;
const season: SeasonCalendarState = { state: 'ready', calendar };

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify(gwSample), { status: 200, headers: { 'content-type': 'application/json' } })),
  );
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

interface Over {
  day?: string | null;
  now?: Date;
  gw?: number;
  future?: boolean;
}
function mount(o: Over = {}) {
  const onDay = vi.fn();
  const onDropDay = vi.fn();
  const onOpen = vi.fn();
  const ui = (p: Over) => (
    <FixturesTab
      gw={p.gw ?? 15}
      future={p.future ?? false}
      season={season}
      managers={managers}
      onOpen={onOpen}
      supporters={supporters}
      day={p.day ?? null}
      onDay={onDay}
      onDropDay={onDropDay}
      now={p.now}
    />
  );
  const r = render(ui(o));
  return { onDay, onDropDay, onOpen, rerender: (p: Over) => r.rerender(ui(p)) };
}
const select = () => screen.findByRole('combobox', { name: 'วันแข่ง' }) as Promise<HTMLSelectElement>;
const heads = () => [...document.querySelectorAll('.fx-day-head')].map((h) => h.textContent);

describe('date dropdown', () => {
  it('is a labelled select with all-days first and one option per Bangkok match day', async () => {
    mount({ now: new Date('2026-12-13T05:00:00Z') });
    const s = await select();
    const opts = [...s.options].map((o) => [o.value, o.textContent]);
    expect(opts[0]).toEqual(['all', 'ทุกวัน']);
    expect(opts.slice(1).map((o) => o[0])).toEqual(['2026-12-12', '2026-12-13', '2026-12-15']);
    expect(opts[2]![1]).toMatch(/ · 2 คู่$/);
  });

  it('defaults to today and shows only that day block', async () => {
    const m = mount({ now: new Date('2026-12-13T05:00:00Z') });
    const s = await select();
    expect(s.value).toBe('2026-12-13');
    expect(document.querySelectorAll('.fx-day')).toHaveLength(1);
    expect(m.onDay).not.toHaveBeenCalled();
    expect(m.onDropDay).not.toHaveBeenCalled();
  });

  it('with no match today, defaults to the next match day', async () => {
    mount({ now: new Date('2026-12-14T05:00:00Z') });
    expect((await select()).value).toBe('2026-12-15');
    expect(document.querySelectorAll('.fx-row')).toHaveLength(1);
  });

  it('when the GW is over, defaults to the last match day', async () => {
    mount({ now: new Date('2026-12-30T05:00:00Z') });
    expect((await select()).value).toBe('2026-12-15');
  });

  it('choosing a day reports it, all shows every block', async () => {
    const m = mount({ now: new Date('2026-12-13T05:00:00Z') });
    fireEvent.change(await select(), { target: { value: '2026-12-12' } });
    expect(m.onDay).toHaveBeenCalledWith('2026-12-12');
    m.rerender({ day: 'all', now: new Date('2026-12-13T05:00:00Z') });
    expect(document.querySelectorAll('.fx-day')).toHaveLength(3);
    expect((await select()).value).toBe('all');
  });

  it('an unknown day falls back to the default and asks to drop the param', async () => {
    const m = mount({ day: '2026-12-31', now: new Date('2026-12-13T05:00:00Z') });
    expect((await select()).value).toBe('2026-12-13');
    await vi.waitFor(() => expect(m.onDropDay).toHaveBeenCalled());
  });

  it('follows the Bangkok midnight rollover on the 60 s clock', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    vi.setSystemTime(new Date('2026-12-12T16:59:30Z')); // 23:59:30 BKK on the 12th
    mount();
    const s = await select();
    expect(s.value).toBe('2026-12-12');
    await act(async () => {
      vi.setSystemTime(new Date('2026-12-12T17:00:20Z'));
      vi.advanceTimersByTime(60_000);
    });
    expect((await select()).value).toBe('2026-12-13');
  });

  it('an explicit day is not moved by the rollover', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    vi.setSystemTime(new Date('2026-12-12T16:59:30Z'));
    mount({ day: '2026-12-15' });
    expect((await select()).value).toBe('2026-12-15');
    await act(async () => {
      vi.setSystemTime(new Date('2026-12-12T17:00:20Z'));
      vi.advanceTimersByTime(60_000);
    });
    expect((await select()).value).toBe('2026-12-15');
  });
});

describe('future gameweek', () => {
  const now = new Date('2026-12-13T05:00:00Z');

  it('builds the day blocks from the season calendar without fetching a GW file', async () => {
    mount({ gw: 16, future: true, now });
    const s = await select();
    expect([...s.options].map((o) => o.value)).toEqual(['all', '2026-12-19', '2026-12-20', 'tbd']);
    expect(s.value).toBe('2026-12-19'); // first match day
    expect(fetch).not.toHaveBeenCalled();
  });

  it('rows are not expandable, show kickoff time and no owner chips', async () => {
    mount({ gw: 16, future: true, day: 'all', now });
    await select();
    expect(heads()).toHaveLength(3);
    expect(heads().at(-1)).toBe('ยังไม่กำหนดวัน');
    expect(document.querySelectorAll('.fx-row button')).toHaveLength(0);
    expect(document.querySelectorAll('.fx-row [aria-expanded]')).toHaveLength(0);
    expect(document.querySelectorAll('.fx-chip')).toHaveLength(0);
    const first = document.querySelector('.fx-row')!;
    expect(within(first as HTMLElement).getByText('19:30')).toBeTruthy();
    expect(within(first as HTMLElement).getByText('ARS')).toBeTruthy();
    expect(document.querySelector('.fx-score')!.textContent).toBe('vs');
  });

  it('a row whose kickoff has passed without a score uses the waiting tone and label', async () => {
    mount({ gw: 16, future: true, day: '2026-12-19', now: new Date('2026-12-19T13:00:00Z') });
    await select();
    const row = document.querySelector('.fx-row')!;
    expect(row.classList.contains('tone-wait')).toBe(true);
    expect(row.classList.contains('tone-pre')).toBe(false);
    expect(within(row as HTMLElement).getByText('กำลังแข่ง · รออัปเดต')).toBeTruthy();
  });

  it('shows a loading note and an error note while the calendar is not ready', async () => {
    const { rerender } = render(
      <FixturesTab gw={16} future season={{ state: 'loading' }} managers={managers} onOpen={() => {}} supporters={supporters} day={null} onDay={() => {}} onDropDay={() => {}} />,
    );
    expect(screen.getByText('กำลังโหลดปฏิทินฤดูกาล…')).toBeTruthy();
    rerender(
      <FixturesTab gw={16} future season={{ state: 'error' }} managers={managers} onOpen={() => {}} supporters={supporters} day={null} onDay={() => {}} onDropDay={() => {}} />,
    );
    expect(screen.getByText(/โหลดปฏิทินฤดูกาลไม่สำเร็จ/)).toBeTruthy();
  });
});

describe('fixture with no owners', () => {
  // Nobody owns a player of FFF (6) or GGG (7): fixture 503 has no owners.
  const unowned = {
    ...gwSample,
    players: gwSample.players.map((p) => (p.team === 6 || p.team === 7 ? { ...p, owners: [], captains: [], bench: [] } : p)),
  };
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify(unowned), { status: 200, headers: { 'content-type': 'application/json' } })),
    );
  });

  it('is not a toggle: no button and no aria-expanded', async () => {
    mount({ day: 'all', now: new Date('2026-12-13T13:00:00Z') });
    await select();
    const rows = [...document.querySelectorAll<HTMLElement>('.fx-row')];
    const row = rows.find((r) => within(r).queryByText('FFF'))!;
    expect(row.querySelector('button')).toBeNull();
    expect(row.querySelector('[aria-expanded]')).toBeNull();
    expect(within(row).getByText('ไม่มีใครในลีกมีนักเตะ')).toBeTruthy();
    expect(row.classList.contains('tone-live')).toBe(true);
    // Owned rows stay toggles.
    const owned = rows.find((r) => within(r).queryByText('AAA') && within(r).queryByText('BBB'))!;
    expect(owned.querySelector('button[aria-expanded="false"]')).not.toBeNull();
  });
});

describe('player points in an expanded fixture', () => {
  // 502 (CCC v DDD) has not started: CCC plays only 502 and 505, so its players have not played yet.
  const notStarted = {
    ...gwSample,
    fixtures: gwSample.fixtures.map((f) => (f.id === 502 ? { ...f, status: 'pre', home_score: null, away_score: null } : f)),
  };
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify(notStarted), { status: 200, headers: { 'content-type': 'application/json' } })),
    );
  });
  const open = (home: string, away: string) => {
    const row = [...document.querySelectorAll<HTMLElement>('.fx-row')].find((r) => within(r).queryByText(home) && within(r).queryByText(away))!;
    fireEvent.click(row.querySelector('button.fx-main')!);
    return row;
  };
  const pts = (row: HTMLElement, name: string) =>
    [...row.querySelectorAll<HTMLElement>('.fx-player')].find((p) => p.textContent?.includes(name))!.querySelector('.fx-pts strong')!;

  it('shows a named "-" for a player whose fixture has not started', async () => {
    mount({ day: 'all', now: new Date('2026-12-13T13:00:00Z') });
    await select();
    const row = open('BBB', 'CCC');
    const s = pts(row, 'Midfielder B');
    expect(s.querySelector('[aria-hidden="true"]')!.textContent).toBe('-');
    expect(s.querySelector('.sr-only')!.textContent).toBe('ยังไม่ได้ลงเล่น');
    const stats = (name: string) =>
      [...row.querySelectorAll<HTMLElement>('.fx-player')].find((p) => p.textContent?.includes(name))!.querySelector('.fx-stats')!.textContent;
    expect(stats('Midfielder B')).toBe('ยังไม่เตะ');
    expect(pts(row, 'Forward A').textContent).toBe('13');
  });

  it('shows 0 for a player with 0 minutes in a finished match', async () => {
    mount({ day: 'all', now: new Date('2026-12-13T13:00:00Z') });
    await select();
    expect(pts(open('AAA', 'BBB'), 'Keeper Two').textContent).toBe('0');
  });
});

describe('player detail from a fixture', () => {
  const openRow = (home: string, away: string) => {
    const row = [...document.querySelectorAll<HTMLElement>('.fx-row')].find((r) => within(r).queryByText(home) && within(r).queryByText(away))!;
    fireEvent.click(row.querySelector('button.fx-main')!);
    return row;
  };

  it('opens the same detail dialog as the squad sheet, and its owner chips open that squad', async () => {
    const m = mount({ day: 'all', now: new Date('2026-12-13T13:00:00Z') });
    await select();
    const row = openRow('AAA', 'BBB');
    const btn = within(row).getByRole('button', { name: 'ดูแต้มของ Forward A' });
    expect(btn.getAttribute('aria-haspopup')).toBe('dialog');
    fireEvent.click(btn);
    const dialog = screen.getByRole('dialog', { name: 'Forward A' });
    expect(within(dialog).getByText('อยู่ในทีม')).toBeTruthy();
    expect(document.getElementById('root')).toBeNull(); // jsdom has no app root: nothing else to make inert
    const chip = within(dialog).getAllByRole('button').find((b) => b.classList.contains('fx-chip'))!;
    fireEvent.click(chip);
    expect(m.onOpen).toHaveBeenCalledTimes(1);
    expect(typeof m.onOpen.mock.calls[0]![0]).toBe('number');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('closes with Escape and leaves the fixture list as it was', async () => {
    mount({ day: 'all', now: new Date('2026-12-13T13:00:00Z') });
    await select();
    const row = openRow('AAA', 'BBB');
    fireEvent.click(within(row).getByRole('button', { name: 'ดูแต้มของ Forward A' }));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(row.querySelector('.fx-players')).toBeTruthy();
  });
});
