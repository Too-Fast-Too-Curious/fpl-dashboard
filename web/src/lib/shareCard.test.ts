import { describe, expect, it } from 'vitest';
import { tFor } from '../i18n/I18nProvider';
import { rankGameweek, type GwRecord, type Manager, type RankedRow } from './league';
import {
  CARD_COLORS,
  CARD_H,
  CARD_W,
  MANAGER_MAX,
  TEAM_MAX,
  ZONE_COLORS,
  shareCard,
  shareFileName,
  type RectOp,
  type ShareCardInput,
  type TextOp,
} from './shareCard';

// Synthetic data only.
const rec = (net: number, extra: Partial<GwRecord> = {}): GwRecord => ({
  raw: net + (extra.hit ?? 0),
  hit: 0,
  net,
  total: 0,
  ...extra,
});
function mgr(id: number, r: GwRecord, names: Partial<Pick<Manager, 'team_name' | 'player_name'>> = {}): Manager {
  return { id, team_name: `Team ${id}`, player_name: `Player ${id}`, history: { '7': r }, ...names };
}
/** Eight managers, nets 80 down to 10, ids 1..8 in rank order. */
const EIGHT = [80, 70, 60, 50, 40, 30, 20, 10].map((net, i) => mgr(i + 1, rec(net)));
const rowsOf = (managers: Manager[]): RankedRow[] => rankGameweek(managers, 7);

function card(over: Partial<ShareCardInput> = {}) {
  return shareCard({ rows: rowsOf(EIGHT), gw: 7, live: false, leagueName: 'Test League', t: tFor('en'), ...over });
}
const texts = (ops: readonly unknown[]) => (ops as (TextOp | RectOp)[]).filter((o): o is TextOp => o.kind === 'text');
const rects = (ops: readonly unknown[]) => (ops as (TextOp | RectOp)[]).filter((o): o is RectOp => o.kind === 'rect');
const textOf = (ops: readonly unknown[], text: string) => texts(ops).find((o) => o.text === text);

describe('shareCard frame', () => {
  it('is a 1080x1350 card that starts with a full background', () => {
    const c = card();
    expect([c.width, c.height]).toEqual([CARD_W, CARD_H]);
    expect([CARD_W, CARD_H]).toEqual([1080, 1350]);
    expect(c.ops[0]).toEqual({ kind: 'rect', x: 0, y: 0, w: 1080, h: 1350, color: CARD_COLORS.bg, radius: 0 });
  });

  it('keeps every operation inside the card', () => {
    for (const n of [1, 8, 20]) {
      const managers = Array.from({ length: n }, (_, i) => mgr(i + 1, rec(100 - i)));
      for (const op of card({ rows: rowsOf(managers) }).ops) {
        expect(op.x).toBeGreaterThanOrEqual(0);
        expect(op.x).toBeLessThanOrEqual(CARD_W);
        expect(op.y).toBeGreaterThanOrEqual(0);
        expect(op.y).toBeLessThanOrEqual(CARD_H);
        if (op.kind === 'rect') expect(op.y + op.h).toBeLessThanOrEqual(CARD_H);
      }
    }
  });

  it('is deterministic', () => {
    expect(card()).toEqual(card());
  });

  it('names the file after the gameweek', () => {
    expect(shareFileName(15)).toBe('gw15.png');
  });
});

describe('shareCard header', () => {
  it('shows the league name and the GW title', () => {
    const { ops } = card();
    expect(textOf(ops, 'Test League')).toMatchObject({ weight: 700, color: CARD_COLORS.fg });
    expect(textOf(ops, 'GW 7 results')).toBeTruthy();
  });

  it('marks a live GW as provisional and a final one not', () => {
    expect(textOf(card({ live: true }).ops, '(provisional)')).toMatchObject({ color: CARD_COLORS.live, align: 'right' });
    expect(textOf(card({ live: false }).ops, '(provisional)')).toBeUndefined();
  });

  it('uses the language of t for the title, the mark and the legend', () => {
    const th = card({ live: true, t: tFor('th') }).ops;
    const en = card({ live: true, t: tFor('en') }).ops;
    expect(textOf(th, tFor('th')('week.title', { gw: 7 }))).toBeTruthy();
    expect(textOf(th, `(${tFor('th')('common.provisional')})`)).toBeTruthy();
    for (const zone of ['win', 'even', 'lose'] as const) {
      expect(textOf(th, tFor('th')(`zone.${zone}`))).toBeTruthy();
      expect(textOf(en, tFor('en')(`zone.${zone}`))).toBeTruthy();
    }
    expect(textOf(en, 'Free coffee')).toBeTruthy();
    expect(textOf(th, 'Free coffee')).toBeUndefined();
    expect(tFor('th')('week.title', { gw: 7 })).not.toBe('GW 7 results');
  });
});

describe('shareCard rows', () => {
  it('lists the managers top to bottom in rank order', () => {
    const { ops } = card();
    const teams = texts(ops).filter((o) => /^Team \d$/.test(o.text));
    expect(teams.map((o) => o.text)).toEqual(EIGHT.map((m) => m.team_name));
    const ys = teams.map((o) => o.y);
    expect(ys).toEqual([...ys].sort((a, b) => a - b));
    expect(new Set(ys).size).toBe(8);
  });

  it('shows rank, manager name and net points on the row', () => {
    const { ops } = card();
    expect(textOf(ops, 'Player 1')).toMatchObject({ color: CARD_COLORS.muted });
    expect(textOf(ops, '80')).toMatchObject({ align: 'right', font: 'cond', weight: 700 });
    const team = textOf(ops, 'Team 1')!;
    const rank = texts(ops).find((o) => o.text === '1' && o.align === 'center')!;
    expect(Math.abs(rank.y - team.y)).toBeLessThan(60);
  });

  it('colours the rank and the row bar by zone: top 3 win, bottom 3 lose, the rest even', () => {
    const { ops } = card();
    const rankColors = [1, 2, 3, 4, 5, 6, 7, 8].map(
      (n) => texts(ops).find((o) => o.text === String(n) && o.align === 'center')!.color,
    );
    const { win, even, lose } = ZONE_COLORS;
    expect(rankColors).toEqual([win, win, win, even, even, lose, lose, lose]);
    const bars = rects(ops).filter((o) => o.w === 12);
    expect(bars.map((o) => o.color)).toEqual(rankColors);
  });

  it('shows a hit only for managers who took one', () => {
    const managers = [mgr(1, rec(60, { hit: 8 })), mgr(2, rec(50)), mgr(3, rec(40))];
    const { ops } = card({ rows: rowsOf(managers) });
    expect(textOf(ops, '-8')).toMatchObject({ color: CARD_COLORS.hit, align: 'right' });
    expect(texts(ops).filter((o) => o.text.startsWith('-'))).toHaveLength(1);
  });

  it('keeps tied managers in the tie-break order of rankGameweek', () => {
    const managers = [
      mgr(5, rec(50, { tb: [2, 1, 0] })),
      mgr(4, rec(50, { tb: [9, 1, 0] })),
      mgr(3, rec(50)),
      mgr(2, rec(50)),
    ];
    const rows = rowsOf(managers);
    const { ops } = card({ rows });
    const teams = texts(ops).filter((o) => /^Team \d$/.test(o.text));
    expect(teams.map((o) => o.text)).toEqual(['Team 4', 'Team 5', 'Team 2', 'Team 3']);
    expect(rows.map((r) => r.rank)).toEqual([1, 2, 3, 4]);
  });

  it('truncates long names to a fixed length with an ellipsis', () => {
    const managers = [mgr(1, rec(50), { team_name: 'T'.repeat(60), player_name: 'P'.repeat(60) })];
    const { ops } = card({ rows: rowsOf(managers), leagueName: 'L'.repeat(80) });
    expect(textOf(ops, `${'T'.repeat(TEAM_MAX - 1)}…`)).toBeTruthy();
    expect(textOf(ops, `${'P'.repeat(MANAGER_MAX - 1)}…`)).toBeTruthy();
    expect(texts(ops).some((o) => /^L+…$/.test(o.text))).toBe(true);
    expect(texts(ops).every((o) => o.text.length <= 30)).toBe(true);
  });

  it('gives every text a width limit that fits the card', () => {
    for (const op of texts(card({ live: true }).ops)) {
      expect(op.maxW).toBeGreaterThan(0);
      expect(op.maxW).toBeLessThanOrEqual(CARD_W);
    }
  });

  it('draws a kit swatch only for managers with a colour', () => {
    const { ops } = card({ kitOf: (id) => (id === 2 ? '#C8102E' : null) });
    expect(rects(ops).filter((o) => o.color === '#C8102E')).toHaveLength(1);
    expect(rects(card().ops).filter((o) => o.color === '#C8102E')).toHaveLength(0);
  });

  it('shrinks the rows so a large league still fits above the legend', () => {
    const managers = Array.from({ length: 20 }, (_, i) => mgr(i + 1, rec(100 - i)));
    const { ops } = card({ rows: rowsOf(managers) });
    const rowRects = rects(ops).filter((o) => o.color === CARD_COLORS.row);
    expect(rowRects).toHaveLength(20);
    const legendTop = textOf(ops, 'Free coffee')!.y - 14;
    expect(Math.max(...rowRects.map((o) => o.y + o.h))).toBeLessThanOrEqual(legendTop);
    expect(rowRects[0]!.h).toBeLessThan(rects(card().ops).find((o) => o.color === CARD_COLORS.row)!.h);
  });

  it('gives only the header and legend when there are no rows', () => {
    const { ops } = card({ rows: [] });
    expect(rects(ops).filter((o) => o.color === CARD_COLORS.row)).toHaveLength(0);
    expect(texts(ops).map((o) => o.text)).toEqual(['Test League', 'GW 7 results', 'Free coffee', 'Even', 'Pay']);
  });
});
