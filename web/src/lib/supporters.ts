/**
 * Which club each manager supports, plus optional cartoon skin and hair colors, from
 * public/supporters.json. Pure, no DOM, no React. The file is optional and untrusted: anything
 * invalid is dropped, never thrown, so a broken or missing file only means "no club".
 *
 * managers accepts two forms per FPL manager id:
 *   "123": "LIV"                                             (v1 string form)
 *   "123": { "club": "LIV", "skin": "#E0AC69", "hair": "#2B1B10", "hair_style": "spiky" }
 *                                    (skin, hair, hair_style optional; unknown fields ignored)
 */

export interface Club {
  /** Three upper-case letters, e.g. "LIV". Always matches CLUB_CODE. */
  code: string;
  name: string;
}

export interface Supporter {
  club: Club;
  /** Validated #RRGGBB, or null to use the deterministic fallback. */
  skin: string | null;
  hair: string | null;
  /** One of HAIR_STYLES, or null for today's short cap. */
  hairStyle: HairStyle | null;
}

export interface Supporters {
  /** FPL manager id -> supporter entry. */
  byManager: ReadonlyMap<number, Supporter>;
}

export interface Look {
  skin: string;
  hair: string;
  /** Absent means today's short cap. */
  hairStyle?: HairStyle;
}

export const HAIR_STYLES = ['short', 'spiky', 'curly'] as const;
export type HairStyle = (typeof HAIR_STYLES)[number];

export const CLUB_CODE = /^[A-Z]{3}$/;
export const HEX_COLOR = /^#[0-9A-Fa-f]{6}$/;
const MANAGER_ID = /^[1-9]\d{0,11}$/;
const MAX_NAME = 40;

/** Fallback palettes, picked deterministically from the manager id. */
export const SKIN_TONES = ['#F1C27D', '#E0AC69', '#C68642', '#8D5524'] as const;
export const HAIR_COLORS = ['#111111', '#2B1B10', '#5B3A1E', '#A0522D'] as const;

export const NO_SUPPORTERS: Supporters = Object.freeze({ byManager: new Map<number, Supporter>() });

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function hairStyle(v: unknown): HairStyle | null {
  return (HAIR_STYLES as readonly unknown[]).includes(v) ? (v as HairStyle) : null;
}

function color(v: unknown): string | null {
  return typeof v === 'string' && HEX_COLOR.test(v) ? v : null;
}

/**
 * Validate supporters.json (schema_version 1). Returns NO_SUPPORTERS when the shape is wrong.
 * Entries with a bad manager id or a code that is not /^[A-Z]{3}$/ are skipped; bad colors are
 * dropped (fallback used). A code without a `clubs` entry is kept with the code as its name (it
 * renders as the neutral kit).
 */
export function parseSupporters(json: unknown): Supporters {
  if (!isRecord(json) || json.schema_version !== 1 || !isRecord(json.managers)) return NO_SUPPORTERS;
  const clubs = isRecord(json.clubs) ? json.clubs : {};
  const byManager = new Map<number, Supporter>();
  for (const [id, value] of Object.entries(json.managers)) {
    const entry = isRecord(value) ? value : { club: value };
    const code = entry.club;
    if (!MANAGER_ID.test(id) || typeof code !== 'string' || !CLUB_CODE.test(code)) continue;
    const clubEntry = Object.hasOwn(clubs, code) ? clubs[code] : undefined;
    const rawName = isRecord(clubEntry) && typeof clubEntry.name === 'string' ? clubEntry.name.trim() : '';
    byManager.set(Number(id), {
      club: { code, name: rawName ? rawName.slice(0, MAX_NAME) : code },
      skin: color(entry.skin),
      hair: color(entry.hair),
      hairStyle: hairStyle(entry.hair_style),
    });
  }
  return { byManager };
}

export function clubFor(s: Supporters, managerId: number): Club | null {
  return s.byManager.get(managerId)?.club ?? null;
}

/** Skin, hair and hair style for the cartoon: from supporters.json, else picked from the id (stable). */
export function lookFor(s: Supporters, managerId: number): Look {
  const e = s.byManager.get(managerId);
  const n = Math.abs(Math.trunc(managerId)) || 0;
  const look: Look = {
    skin: e?.skin ?? SKIN_TONES[n % SKIN_TONES.length]!,
    hair: e?.hair ?? HAIR_COLORS[Math.floor(n / SKIN_TONES.length) % HAIR_COLORS.length]!,
  };
  if (e?.hairStyle) look.hairStyle = e.hairStyle;
  return look;
}
