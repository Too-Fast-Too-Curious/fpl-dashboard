// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { I18nProvider } from './i18n/I18nProvider';
import { gwSample } from './lib/testdata/gwSample';
import { leagueSample } from './lib/testdata/leagueSample';

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
const seasonFixtures = {
  schema_version: 1,
  fixtures: [
    { id: 90, gw: 16, ko: '2026-12-19T12:30:00Z', home: 1, away: 2 },
    { id: 91, gw: 17, ko: '2026-12-26T12:30:00Z', home: 2, away: 1 },
  ],
};
const seasonTeams = { schema_version: 1, teams: [{ id: 1, short: 'AAA', name: 'Alpha FC', code: 9101 }, { id: 2, short: 'BBB', name: 'Bravo United', code: 9102 }] };

let leagueFails = false;
function route(url: string): Response {
  if (url.includes('data/league.json')) {
    if (leagueFails) throw new TypeError('network down');
    return json(leagueSample);
  }
  if (url.includes('data/gw/15.json')) return json(gwSample);
  if (url.includes('data/season/fixtures.json')) return json(seasonFixtures);
  if (url.includes('data/season/teams.json')) return json(seasonTeams);
  return new Response('', { status: 404 });
}

function setDesktop(desktop: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: desktop && query.includes('min-width: 1024px'),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

async function mount(search: string, desktop: boolean) {
  window.history.replaceState(null, '', `/fpl-dashboard/${search}`);
  setDesktop(desktop);
  render(
    <I18nProvider>
      <App />
    </I18nProvider>,
  );
  await screen.findByRole('heading', { level: 1, name: leagueSample.league_name });
}

const params = () => new URLSearchParams(window.location.search);
const gwLabel = () => document.querySelector('.gw-label')!.textContent;
const next = () => screen.getByRole('button', { name: 'Gameweek ถัดไป' });
const prev = () => screen.getByRole('button', { name: 'Gameweek ก่อนหน้า' });

class NoopResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

beforeEach(() => {
  leagueFails = false;
  vi.stubGlobal('ResizeObserver', NoopResizeObserver);
  vi.stubGlobal('fetch', vi.fn(async (url: string) => route(String(url))));
  vi.stubGlobal('scrollTo', () => {});
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe('App URL wiring on desktop', () => {
  it('stepping into a future GW sets tab=fixtures, clears day and shows only the fixtures panel', async () => {
    await mount('?gw=15&day=2026-12-13', true);
    await waitFor(() => expect(next().getAttribute('aria-disabled')).toBeNull());
    fireEvent.click(next());
    expect(params().get('gw')).toBe('16');
    expect(params().get('tab')).toBe('fixtures');
    expect(params().has('day')).toBe(false);
    expect(document.querySelector('.desktop-grid')).toBeNull();
    expect(await screen.findByRole('heading', { name: /ฟิกซ์เจอร์ GW 16/ })).toBeTruthy();
  });

  it('stepping back to the current GW removes the tab it added and restores the grid', async () => {
    await mount('?gw=15', true);
    await waitFor(() => expect(next().getAttribute('aria-disabled')).toBeNull());
    fireEvent.click(next());
    fireEvent.click(prev());
    expect(params().get('gw')).toBe('15');
    expect(params().has('tab')).toBe(false);
    expect(document.querySelector('.desktop-grid')).not.toBeNull();
  });

  it('a deep link to a future GW without tab=fixtures uses the desktop ceiling', async () => {
    await mount('?gw=16', true);
    await screen.findByRole('heading', { name: /ฟิกซ์เจอร์ GW 16/ });
    expect(gwLabel()).toBe('GW16');
  });

  it('the arrows stop at the last GW of the season calendar', async () => {
    await mount('?gw=17&tab=fixtures', true);
    await screen.findByRole('heading', { name: /ฟิกซ์เจอร์ GW 17/ });
    expect(next().getAttribute('aria-disabled')).toBe('true');
    expect(prev().getAttribute('aria-disabled')).toBeNull();
  });

  it('a failed reload keeps the dashboard and shows a notice instead of the error card', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await mount('?gw=15', true);
    leagueFails = true;
    fireEvent.click(screen.getByRole('button', { name: 'โหลดข้อมูลใหม่' }));
    expect(await screen.findByText('อัปเดตข้อมูลไม่สำเร็จ ยังแสดงข้อมูลชุดล่าสุดอยู่')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('heading', { level: 1, name: leagueSample.league_name })).toBeTruthy();
  });
});

describe('App URL wiring on mobile', () => {
  it('a deep link to a future GW on the week tab clamps to the current GW', async () => {
    await mount('?gw=16', false);
    expect(gwLabel()).toBe('GW15');
    expect(next().getAttribute('aria-disabled')).toBe('true');
  });

  it('the fixtures tab may step past the current GW and keeps its tab when stepping back', async () => {
    await mount('?gw=15&tab=fixtures', false);
    await waitFor(() => expect(next().getAttribute('aria-disabled')).toBeNull());
    fireEvent.click(next());
    expect(params().get('gw')).toBe('16');
    fireEvent.click(prev());
    expect(params().get('gw')).toBe('15');
    expect(params().get('tab')).toBe('fixtures');
  });
});

describe('App squad sheet history', () => {
  it('opening pushes a sheet entry and closing steps back to the page without m', async () => {
    await mount('?gw=15', false);
    const before = window.history.length;
    fireEvent.click(document.querySelector('[data-sq-row="1001"]')!);
    expect(params().get('m')).toBe('1001');
    expect(window.history.length).toBe(before + 1);
    expect((window.history.state as { sheet?: boolean }).sheet).toBe(true);
    expect(await screen.findByRole('dialog')).toBeTruthy();
    const back = vi.spyOn(window.history, 'back');
    fireEvent.click(screen.getByRole('button', { name: 'ปิด' }));
    expect(back).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(params().has('m')).toBe(false));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('closing a deep-linked sheet replaces the entry and drops m and sv', async () => {
    await mount('?gw=15&m=1001&sv=list', false);
    expect(await screen.findByRole('dialog')).toBeTruthy();
    const back = vi.spyOn(window.history, 'back');
    const before = window.history.length;
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'ปิด' }));
    });
    expect(back).not.toHaveBeenCalled();
    expect(window.history.length).toBe(before);
    expect(window.location.search).toBe('?gw=15');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });
});

describe('GW shared with the bot tab', () => {
  const botRow = (gw: number) => ({ gw, deadline: '2030-01-01T11:00:00Z', predicted: 60, points: 0, final: false, started: false, simulated: false });
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) =>
      String(url).includes('data/bot/index.json') ? json({ schema_version: 1, gws: [botRow(16), botRow(15)] }) : route(String(url))));
  });
  const tab = (id: string) => fireEvent.click(document.getElementById(`tab-${id}`)!);

  it('keeps the GW between tabs and lets the header arrows reach the next bot team', async () => {
    await mount('?gw=14', false);
    tab('bot');
    expect(gwLabel()).toBe('GW14');
    fireEvent.click(next());
    await waitFor(() => expect(next().getAttribute('aria-disabled')).toBeNull());
    fireEvent.click(next());
    expect([gwLabel(), params().get('tab')]).toEqual(['GW16', 'bot']);
    expect(next().getAttribute('aria-disabled')).toBe('true');
    tab('fixtures');
    expect(gwLabel()).toBe('GW16');
    tab('week');
    expect(gwLabel()).toBe('GW15');
  });

  it('opens the LINE link on the next GW, on phones and next to the fixtures on desktop', async () => {
    await mount('?gw=16&tab=bot', false);
    expect(gwLabel()).toBe('GW16');
    cleanup();
    await mount('?gw=16&tab=bot', true);
    expect(await screen.findByRole('heading', { name: /บอทจัดทีม GW16/ })).toBeTruthy();
    expect(screen.getByRole('heading', { name: /ฟิกซ์เจอร์ GW 16/ })).toBeTruthy();
  });
});
