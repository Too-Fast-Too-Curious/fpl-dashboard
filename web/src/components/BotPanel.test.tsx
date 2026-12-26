// @vitest-environment jsdom
import { useState } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider';
import { loadBotIndex, parseBotIndex, useBotIndex } from '../lib/botPicks';
import type { Supporters } from '../lib/supporters';
import { gwSample } from '../lib/testdata/gwSample';
import { BotPanel } from './BotPanel';

const row = (gw: number, started: boolean) => ({
  gw, deadline: '2030-01-01T11:00:00Z', predicted: 61.1, points: started ? 48 : 0, final: started, started, simulated: started,
});
const index = { schema_version: 1, gws: [row(16, false), row(15, true)] };
const base = Object.values(gwSample.squads)[0]!;
// The bot never plays a chip: a normal captain, not the sample's Triple Captain.
const squad = { ...base, picks: base.picks.map((p) => ({ ...p, mult: Math.min(p.mult, 2) })) };
const CAPTAIN = squad.picks.find((p) => p.c)!;
const file = (gw: number) => ({
  ...gwSample,
  gw,
  squads: { '0': { ...squad, chip: null, hit: 0 } },
  bot: {
    picked_at: '', deadline: '2030-01-01T11:00:00Z', formation: '3-5-2', cost: 998, predicted: 61.1,
    xp: Object.fromEntries(squad.picks.map((p) => [p.el, 5.5])), simulated: gw === 15,
    ...(gw === 16 && { why: { [CAPTAIN.el]: { base: 0.7, playing: 2.1, attack: 3.4, defence: -0.7, transfers: 0 } } }),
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
function Panel({ gw }: { gw: number }) {
  const [attempt, setAttempt] = useState(0);
  const index = useBotIndex(true, String(attempt));
  return (
    <BotPanel
      gw={gw}
      index={index}
      supporters={{ byManager: new Map() } as Supporters}
      loadKey={String(attempt)}
      onRetry={() => setAttempt((n) => n + 1)}
    />
  );
}
const ui = (gw = 16) => (
  <I18nProvider>
    <Panel gw={gw} />
  </I18nProvider>
);

describe('BotPanel', () => {
  it('shows the coming GW with expected points, the captain doubled', async () => {
    render(ui());
    expect(await screen.findByText(/£99\.8m/)).toBeTruthy();
    expect(screen.getByText('61.1')).toBeTruthy();
    expect(screen.getAllByText('11').length).toBeGreaterThan(0);
    expect(screen.getAllByText('5.5').length).toBeGreaterThan(5);
    expect(screen.queryByText('Points')).toBeNull();
    expect(screen.getByText(/may change/)).toBeTruthy();
  });

  it('shows real points for a past GW and says it is a test on past data', async () => {
    render(ui(15));
    expect(await screen.findByText('Points')).toBeTruthy();
    expect(screen.queryByText('5.5')).toBeNull();
    expect(screen.getByText(/Past-data test/)).toBeTruthy();
    expect(screen.getByText(/Predicted 61\.1/)).toBeTruthy();
  });

  it('tells why a player was picked, biggest reason first and the base last', async () => {
    const { rerender } = render(ui());
    await screen.findByText(/£99\.8m/);
    const open = () => fireEvent.click(document.querySelector(`.bot-panel [data-pd-el="${CAPTAIN.el}"]`)!);
    open();
    const why = screen.getByRole('region', { name: 'Why the bot picked them' });
    expect([...why.querySelectorAll('tbody td')].map((c) => c.textContent)).toEqual(['+3.4', '+2.1', '−0.7', '+0.7']);
    expect(why.querySelector('tfoot td')!.textContent).toBe('5.5');
    expect(why.textContent).toContain('count twice');
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    rerender(ui(15));
    await screen.findByText(/Past-data test/);
    open();
    expect(screen.getByText(/No reasons were saved/)).toBeTruthy();
  });

  it('switches between the models, starting with the one LINE uses', async () => {
    const models = { A: [{ ...row(16, false), folder: 'a' }, { ...row(15, true), folder: '' }], B: [{ ...row(16, false), folder: '' }] };
    responses = {
      'bot/index.json': () => json({ ...index, models }),
      'bot/a/16.json': () => json({ ...file(16), bot: { ...file(16).bot, cost: 975 } }),
      'bot/16.json': () => json(file(16)),
      'bot/15.json': () => json(file(15)),
    };
    const { rerender } = render(ui());
    expect(await screen.findByText(/£99\.8m/)).toBeTruthy();
    const select = screen.getByRole<HTMLSelectElement>('combobox', { name: 'Model' });
    expect(select.value).toBe('B');
    fireEvent.change(select, { target: { value: 'A' } });
    expect(await screen.findByText(/£97\.5m/)).toBeTruthy();
    rerender(ui(15));
    expect(await screen.findByText(/Past-data test/)).toBeTruthy();
    fireEvent.change(select, { target: { value: 'B' } });
    expect(await screen.findByText(/no team for this gameweek/)).toBeTruthy();
    expect(screen.getByRole('combobox', { name: 'Model' })).toBeTruthy();
  });

  it('shows the match odds for model B, or says there are none yet', async () => {
    const fx = gwSample.fixtures[0]!;
    const withBot = (extra: object) => () => json({ ...file(16), bot: { ...file(16).bot, ...extra } });
    responses['bot/16.json'] = withBot({ model: 'B', matches: { [fx.id]: { goals: [1.8, 0.9], chances: [58, 23, 19] } } });
    const { unmount } = render(ui());
    const region = await screen.findByRole('region', { name: 'Match odds' });
    expect([...region.querySelectorAll('tbody td')].map((c) => c.textContent)).toEqual(['58%', '23%', '19%', '1.8 – 0.9']);
    expect(region.querySelector('.bot-odds-top')!.textContent).toBe('58%');
    unmount();
    responses['bot/16.json'] = withBot({ model: 'B' });
    render(ui());
    expect(await screen.findByText(/Not every match has odds yet/)).toBeTruthy();
    cleanup();
    responses['bot/16.json'] = withBot({ model: 'A' });
    render(ui());
    await screen.findByText(/£99\.8m/);
    expect(screen.queryByRole('region', { name: 'Match odds' })).toBeNull();
  });

  it('has no dropdown when the index knows only one model', async () => {
    render(ui());
    await screen.findByText(/£99\.8m/);
    expect(screen.queryByRole('combobox', { name: 'Model' })).toBeNull();
  });

  it('says so for a GW without a bot team instead of showing another GW', async () => {
    render(ui(1));
    expect(await screen.findByText(/no team for this gameweek/)).toBeTruthy();
    expect(document.querySelector('.lp')).toBeNull();
  });

  it('says so when there is no team, and offers a retry after an error', async () => {
    responses = {};
    const { unmount } = render(ui());
    expect(await screen.findByText(/no team for this gameweek/)).toBeTruthy();
    unmount();
    responses = { 'bot/index.json': () => new Response('', { status: 500 }) };
    render(ui());
    expect(await screen.findByRole('alert')).toBeTruthy();
    responses = { 'bot/index.json': () => json(index), 'bot/16.json': () => json(file(16)) };
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText(/£99\.8m/)).toBeTruthy();
  });
});

describe('bot index', () => {
  it('rejects bad data and treats an HTML fallback as missing', async () => {
    expect(parseBotIndex({ schema_version: 2, gws: [] })).toBeNull();
    expect(parseBotIndex({ schema_version: 1, gws: [{}] })).toEqual([]);
    const html = async () => new Response('<html>', { status: 200, headers: { 'content-type': 'text/html' } });
    expect((await loadBotIndex(undefined, html as typeof fetch)).state).toBe('missing');
  });
});
