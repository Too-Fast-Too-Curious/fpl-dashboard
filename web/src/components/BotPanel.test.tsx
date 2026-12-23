// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider';
import { loadBotIndex, parseBotIndex, pickBotGw } from '../lib/botPicks';
import type { Supporters } from '../lib/supporters';
import { gwSample } from '../lib/testdata/gwSample';
import { BotLink, BotPanel } from './BotPanel';

const row = (gw: number, started: boolean) => ({
  gw, deadline: '2030-01-01T11:00:00Z', predicted: 61.1, points: started ? 48 : 0, final: started, started, simulated: started,
});
const index = { schema_version: 1, gws: [row(16, false), row(15, true)] };
const base = Object.values(gwSample.squads)[0]!;
// The bot never plays a chip: a normal captain, not the sample's Triple Captain.
const squad = { ...base, picks: base.picks.map((p) => ({ ...p, mult: Math.min(p.mult, 2) })) };
const file = (gw: number) => ({
  ...gwSample,
  gw,
  squads: { '0': { ...squad, chip: null, hit: 0 } },
  bot: {
    picked_at: '', deadline: '2030-01-01T11:00:00Z', formation: '3-5-2', cost: 998, predicted: 61.1,
    xp: Object.fromEntries(squad.picks.map((p) => [p.el, 5.5])), simulated: gw === 15,
  },
});
const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200, headers: { 'content-type': 'application/json' } });

let responses: Record<string, () => Response>;
beforeEach(() => {
  window.localStorage.clear();
  window.history.replaceState(null, '', '/?lang=en');
  responses = { 'bot/index.json': () => json(index), 'bot/16.json': () => json(file(16)), 'bot/15.json': () => json(file(15)) };
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    const hit = Object.keys(responses).find((k) => String(url).includes(k));
    return hit ? responses[hit]!() : new Response('', { status: 404 });
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const ui = (gw = 15) => (
  <I18nProvider>
    <BotPanel gw={gw} supporters={{ byManager: new Map() } as Supporters} reloadKey={0} />
  </I18nProvider>
);

describe('BotPanel', () => {
  it('opens on the coming GW with expected points, the captain doubled', async () => {
    render(ui());
    expect(await screen.findByText(/£99\.8m/)).toBeTruthy();
    expect(screen.getByText('61.1')).toBeTruthy();
    expect(screen.getAllByText('11').length).toBeGreaterThan(0);
    expect(screen.getAllByText('5.5').length).toBeGreaterThan(5);
    expect(screen.queryByText('Points')).toBeNull();
    expect(screen.getByText(/may change/)).toBeTruthy();
  });

  it('shows real points for a past GW and says it is a test on past data', async () => {
    render(ui());
    fireEvent.click(await screen.findByRole('button', { name: 'Previous gameweek' }));
    expect(await screen.findByText('Points')).toBeTruthy();
    expect(screen.queryByText('5.5')).toBeNull();
    expect(screen.getByText(/Past-data test/)).toBeTruthy();
    expect(screen.getByText(/Predicted 61\.1/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Previous gameweek' }).getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Next gameweek' }));
    expect(await screen.findByText(/may change/)).toBeTruthy();
  });

  it('follows the GW stepper once it moves', async () => {
    const { rerender } = render(ui(14));
    await screen.findByText(/£99\.8m/);
    rerender(ui(15));
    expect(await screen.findByText(/Past-data test/)).toBeTruthy();
  });

  it('says so when there is no team, and offers a retry after an error', async () => {
    responses = {};
    const { unmount } = render(ui());
    expect(await screen.findByText(/has not picked/)).toBeTruthy();
    unmount();
    responses = { 'bot/index.json': () => new Response('', { status: 500 }) };
    render(ui());
    expect(await screen.findByRole('alert')).toBeTruthy();
    responses = { 'bot/index.json': () => json(index), 'bot/16.json': () => json(file(16)) };
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText(/£99\.8m/)).toBeTruthy();
  });
});

describe('BotLink', () => {
  const link = (onOpen = () => {}) => (
    <I18nProvider>
      <BotLink reloadKey={0} onOpen={onOpen} />
    </I18nProvider>
  );
  it('shows the newest GW and opens the bot page', async () => {
    const onOpen = vi.fn();
    render(link(onOpen));
    fireEvent.click(await screen.findByRole('button', { name: /GW16 · Predicted 61\.1/ }));
    expect(onOpen).toHaveBeenCalledOnce();
  });
  it('shows nothing without a bot team', async () => {
    responses = {};
    render(link());
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('bot index', () => {
  it('rejects bad data and treats an HTML fallback as missing', async () => {
    expect(parseBotIndex({ schema_version: 2, gws: [] })).toBeNull();
    expect(parseBotIndex({ schema_version: 1, gws: [{}] })).toEqual([]);
    const html = async () => new Response('<html>', { status: 200, headers: { 'content-type': 'text/html' } });
    expect((await loadBotIndex(undefined, html as typeof fetch)).state).toBe('missing');
  });
  it('falls back to the newest GW', () => {
    expect(pickBotGw(index.gws, 3)?.gw).toBe(16);
    expect(pickBotGw([], 3)).toBeNull();
  });
});
