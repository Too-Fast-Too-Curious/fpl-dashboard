/**
 * Layout of the shareable gameweek image: a pure function from the ranked rows to a list of draw
 * operations. No DOM, no canvas: components/ShareButton.tsx paints the result. The card uses its own
 * fixed dark palette (the "Night pitch" tokens of styles.css) so it looks the same in either theme,
 * and it never references an image, so the canvas is never tainted by a cross-origin picture.
 */
import { shortName } from './charts';
import type { RankedRow, Zone } from './league';

/** The two strings the card needs translated; the app's `t` satisfies this. */
export type ShareT = (
  key: 'week.title' | 'common.provisional' | 'zone.win' | 'zone.even' | 'zone.lose',
  vars?: Record<string, string | number>,
) => string;

/** `main` is the body font (Kanit), `cond` the condensed number font (Barlow Condensed). */
export type ShareFont = 'main' | 'cond';

export interface RectOp {
  kind: 'rect';
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  /** Corner radius in px; 0 is a plain rectangle. */
  radius: number;
}

export interface TextOp {
  kind: 'text';
  text: string;
  /** Anchor point: `x` follows `align`, `y` is the vertical middle of the line. */
  x: number;
  y: number;
  size: number;
  weight: 400 | 600 | 700;
  color: string;
  align: 'left' | 'right' | 'center';
  font: ShareFont;
  /** The painter squeezes the text to this width when it is wider. */
  maxW: number;
}

export type DrawOp = RectOp | TextOp;

export interface ShareCard {
  width: number;
  height: number;
  ops: DrawOp[];
}

export interface ShareCardInput {
  /** Output of rankGameweek(), already in rank order. */
  rows: readonly RankedRow[];
  gw: number;
  /** A live GW is marked provisional. */
  live: boolean;
  leagueName: string;
  t: ShareT;
  /** Shirt colour (#RRGGBB) for a manager id; absent or null draws no swatch. */
  kitOf?: (managerId: number) => string | null;
}

export const CARD_W = 1080;
export const CARD_H = 1350;

export const CARD_COLORS = Object.freeze({
  bg: '#07141f',
  row: '#0e2233',
  fg: '#eaf6ff',
  muted: '#8fb3c9',
  live: '#facc15',
  hit: '#fb7185',
});

/** Zone colours on the dark card. */
export const ZONE_COLORS: Readonly<Record<Zone, string>> = Object.freeze({
  win: '#a3e635',
  even: '#6b8aa0',
  lose: '#fb7185',
});

/** Longest league, team and manager names, in characters (grapheme clusters). */
export const LEAGUE_MAX = 28;
export const TEAM_MAX = 24;
export const MANAGER_MAX = 28;

const PAD = 60;
const ROWS_TOP = 230;
const ROWS_BOTTOM = 1250;
const ROW_MAX = 124;
const ROW_GAP = 8;
const LEGEND_Y = 1300;
const ZONES: readonly Zone[] = ['win', 'even', 'lose'];

/** Draw operations for the GW result card, in paint order. Empty rows give the header and legend only. */
export function shareCard({ rows, gw, live, leagueName, t, kitOf }: ShareCardInput): ShareCard {
  const { bg, row, fg, muted, live: liveColor, hit: hitColor } = CARD_COLORS;
  const inner = CARD_W - PAD * 2;
  const ops: DrawOp[] = [{ kind: 'rect', x: 0, y: 0, w: CARD_W, h: CARD_H, color: bg, radius: 0 }];

  ops.push({
    kind: 'text',
    text: shortName(leagueName, LEAGUE_MAX),
    x: PAD,
    y: 96,
    size: 60,
    weight: 700,
    color: fg,
    align: 'left',
    font: 'main',
    maxW: inner,
  });
  ops.push({
    kind: 'text',
    text: t('week.title', { gw }),
    x: PAD,
    y: 168,
    size: 40,
    weight: 600,
    color: muted,
    align: 'left',
    font: 'main',
    maxW: live ? inner - 340 : inner,
  });
  if (live) {
    ops.push({
      kind: 'text',
      text: `(${t('common.provisional')})`,
      x: CARD_W - PAD,
      y: 168,
      size: 36,
      weight: 600,
      color: liveColor,
      align: 'right',
      font: 'main',
      maxW: 320,
    });
  }

  // Rows share the space between the header and the legend; many managers get shorter rows.
  const pitch = rows.length > 0 ? Math.min(ROW_MAX, Math.floor((ROWS_BOTTOM - ROWS_TOP) / rows.length)) : ROW_MAX;
  const h = pitch - ROW_GAP;
  const teamSize = Math.round(h * 0.33);
  const nameSize = Math.round(h * 0.24);
  const numSize = Math.round(h * 0.56);
  const ptsW = 150;
  const hitW = 90;
  const rankW = 80;
  const swatchW = 16;
  const nameX = PAD + 12 + rankW + swatchW + 20;

  rows.forEach((r, i) => {
    const top = ROWS_TOP + i * pitch;
    const mid = top + h / 2;
    const zone = ZONE_COLORS[r.zone];
    const nameW = CARD_W - PAD - ptsW - (r.hit > 0 ? hitW : 0) - 16 - nameX;
    ops.push({ kind: 'rect', x: PAD, y: top, w: inner, h, color: row, radius: 10 });
    ops.push({ kind: 'rect', x: PAD, y: top, w: 12, h, color: zone, radius: 4 });
    ops.push({
      kind: 'text',
      text: String(r.rank),
      x: PAD + 12 + rankW / 2,
      y: mid,
      size: Math.round(h * 0.46),
      weight: 700,
      color: zone,
      align: 'center',
      font: 'cond',
      maxW: rankW,
    });
    const kit = kitOf?.(r.id) ?? null;
    if (kit) {
      ops.push({
        kind: 'rect',
        x: PAD + 12 + rankW,
        y: top + h * 0.22,
        w: swatchW,
        h: h * 0.56,
        color: kit,
        radius: 4,
      });
    }
    ops.push({
      kind: 'text',
      text: shortName(r.team_name, TEAM_MAX),
      x: nameX,
      y: top + h * 0.34,
      size: teamSize,
      weight: 600,
      color: fg,
      align: 'left',
      font: 'main',
      maxW: nameW,
    });
    ops.push({
      kind: 'text',
      text: shortName(r.player_name, MANAGER_MAX),
      x: nameX,
      y: top + h * 0.72,
      size: nameSize,
      weight: 400,
      color: muted,
      align: 'left',
      font: 'main',
      maxW: nameW,
    });
    if (r.hit > 0) {
      ops.push({
        kind: 'text',
        text: `-${r.hit}`,
        x: CARD_W - PAD - ptsW - 8,
        y: mid,
        size: Math.round(h * 0.3),
        weight: 600,
        color: hitColor,
        align: 'right',
        font: 'cond',
        maxW: hitW,
      });
    }
    ops.push({
      kind: 'text',
      text: String(r.net),
      x: CARD_W - PAD - 24,
      y: mid,
      size: numSize,
      weight: 700,
      color: fg,
      align: 'right',
      font: 'cond',
      maxW: ptsW - 24,
    });
  });

  // Legend: one colour chip and name per zone, in three equal columns.
  const col = inner / ZONES.length;
  ZONES.forEach((zone, i) => {
    const x = PAD + i * col;
    ops.push({ kind: 'rect', x, y: LEGEND_Y - 12, w: 24, h: 24, color: ZONE_COLORS[zone], radius: 4 });
    ops.push({
      kind: 'text',
      text: t(`zone.${zone}`),
      x: x + 36,
      y: LEGEND_Y,
      size: 28,
      weight: 400,
      color: muted,
      align: 'left',
      font: 'main',
      maxW: col - 48,
    });
  });

  return { width: CARD_W, height: CARD_H, ops };
}

/** File name of the shared image, e.g. "gw15.png". */
export function shareFileName(gw: number): string {
  return `gw${gw}.png`;
}
