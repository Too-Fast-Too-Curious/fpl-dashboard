import { useEffect, useState } from 'react';
import { loadGwFile, type GwFile, type GwFileState } from './gwFile';
import { dataUrl } from './paths';

/** The bot team files (data/bot, written by fpl/botpicks.py) hold one squad under this manager id. */
export const BOT_ID = 0;

/** One row of data/bot/index.json, newest GW first. */
export interface BotGw {
  gw: number;
  /** ISO UTC time. */
  deadline: string;
  predicted: number;
  points: number;
  final: boolean;
  started: boolean;
  /** The algorithm was run on past data: the bot did not exist yet. */
  simulated: boolean;
  /** Subfolder of data/bot that holds the model's file; empty for the team LINE uses. */
  folder?: string;
}

/** B is the one LINE sends; A is the older formula, kept to compare with. */
export type BotModel = 'A' | 'B';
export const BOT_MODELS: BotModel[] = ['A', 'B'];
export type BotModels = Record<BotModel, BotGw[]>;

/** The groups of inputs in fpl/botteam.py. */
export const BOT_REASONS = ['base', 'playing', 'attack', 'defence', 'actions', 'owned', 'transfers'] as const;
export type BotReason = (typeof BOT_REASONS)[number];

/** The `bot` part of data/bot/{gw}.json; the rest has the shape of a GW file. */
export interface BotInfo {
  /** Points each reason adds to the player's `xp`, by element id. Missing in the first files. */
  why?: Record<string, Partial<Record<BotReason, number>>>;
  picked_at: string;
  deadline: string;
  formation: string;
  /** Tenths of a million. */
  cost: number;
  predicted: number;
  /** Expected points by element id. */
  xp: Record<string, number>;
  simulated?: boolean;
  /** Missing in files from before there were two models: those are model A. */
  model?: BotModel;
  /** By fixture id, worked out from bookmaker odds; missing when no odds were used. */
  matches?: Record<string, BotMatch>;
}
export interface BotMatch {
  /** Expected goals: home, away. */
  goals: [number, number];
  /** Percent, adding up to 100: home win, draw, away win. */
  chances: [number, number, number];
}
export type BotFile = GwFile & { bot: BotInfo };

export function parseBotIndex(json: unknown): BotGw[] | null {
  if (typeof json !== 'object' || json === null) return null;
  const { schema_version: version, gws } = json as Record<string, unknown>;
  if (version !== 1 || !Array.isArray(gws)) return null;
  return (gws as BotGw[]).filter((g) => typeof g?.gw === 'number' && typeof g.deadline === 'string');
}

/** The teams of both models; null in an index from before there were two. */
export function parseBotModels(json: unknown): BotModels | null {
  const models = (json as { models?: unknown }).models as Partial<Record<BotModel, unknown>> | undefined;
  const rows = (model: BotModel) => parseBotIndex({ schema_version: 1, gws: models?.[model] });
  const [a, b] = [rows('A'), rows('B')];
  return a && b ? { A: a, B: b } : null;
}

export function botInfo(file: GwFile): BotInfo | null {
  const bot = (file as Partial<BotFile>).bot;
  return bot && typeof bot.xp === 'object' && bot.xp !== null ? bot : null;
}

/** The player's reasons, most points first and the shared base last; null when the file has none. */
export function botReasons(bot: BotInfo, el: number): { id: BotReason; pts: number }[] | null {
  const why = bot.why?.[el];
  if (!why) return null;
  return BOT_REASONS.map((id) => ({ id, pts: why[id] ?? 0 }))
    .filter((r) => r.pts !== 0)
    .sort((a, b) => Number(a.id === 'base') - Number(b.id === 'base') || b.pts - a.pts);
}

export type BotIndexState = { state: 'loading' | 'missing' | 'error' } | { state: 'ready'; gws: BotGw[]; models: BotModels | null };

/** Never throws. No file, or an empty one, is 'missing'. */
export async function loadBotIndex(signal?: AbortSignal, fetchImpl: typeof fetch = fetch): Promise<BotIndexState> {
  try {
    const res = await fetchImpl(dataUrl('data/bot/index.json'), { signal, cache: 'no-cache' });
    if (res.status === 404) return { state: 'missing' };
    if (!res.ok) return { state: 'error' };
    // vite dev/preview serve index.html with 200 for a missing file
    if (!/json/i.test(res.headers?.get('content-type') ?? 'application/json')) return { state: 'missing' };
    const body: unknown = await res.json();
    const gws = parseBotIndex(body);
    if (!gws) return { state: 'error' };
    return gws.length ? { state: 'ready', gws, models: parseBotModels(body) } : { state: 'missing' };
  } catch {
    return { state: 'error' };
  }
}

/** Loads nothing until `enabled`. `key` is only a retry token: change it to load again. */
export function useBotIndex(enabled: boolean, key: string): BotIndexState {
  const [done, setDone] = useState<{ key: string; result: BotIndexState } | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const ctrl = new AbortController();
    void loadBotIndex(ctrl.signal).then((result) => {
      if (!ctrl.signal.aborted) setDone({ key, result });
    });
    return () => ctrl.abort();
  }, [enabled, key]);
  // Keep the old list while a reload runs, so the panel does not flash.
  return done ? done.result : { state: 'loading' };
}

export function useBotFile(gw: number | null, folder: string, key: string): { state: GwFileState; file?: GwFile } {
  const id = `${folder}/${gw}`;
  const [done, setDone] = useState<{ id: string; key: string; state: GwFileState; file?: GwFile } | null>(null);
  useEffect(() => {
    if (gw === null) return;
    const ctrl = new AbortController();
    void loadGwFile(gw, ctrl.signal, fetch, folder ? `data/bot/${folder}` : 'data/bot').then((r) => {
      if (!ctrl.signal.aborted) setDone({ id, key, ...r });
    });
    return () => ctrl.abort();
  }, [gw, folder, id, key]);
  return done && done.id === id && (done.key === key || done.state === 'ready') ? done : { state: 'loading' };
}
