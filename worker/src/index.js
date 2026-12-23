// fpl-line: LINE webhook. Collects user IDs in Workers Logs and answers /botpick.
// Secrets: LINE_CHANNEL_SECRET, LINE_CHANNEL_ACCESS_TOKEN.
// Optional: LINE_GROUP_ID. When set, events from any other group are ignored.
const SITE = "https://too-fast-too-curious.github.io/fpl-dashboard";
const LINE = "https://api.line.me/v2/bot";
const TIMEOUT_MS = 8000;

// Colours follow the bot's LINE card (fpl/flex.py).
const NAVY = "#0B1F33", PAGE = "#F4F5F7", FG = "#111827", MUTED = "#6B7280";
const SUB = "#CBD5E1", YELLOW = "#FACC15";
const PITCH = "#0C6334", PITCH_LIGHT = "#CDE8D6";
// Flat club colours [background, text], not official kits. Unknown clubs are grey.
const CLUBS = {
  ARS: ["#EF0107", "#FFFFFF"], AVL: ["#670E36", "#FFFFFF"], BHA: ["#0057B8", "#FFFFFF"],
  BOU: ["#B50E12", "#FFFFFF"], BRE: ["#E30613", "#FFFFFF"], CHE: ["#034694", "#FFFFFF"],
  COV: ["#6CB4EE", "#111111"], CRY: ["#1B458F", "#FFFFFF"], EVE: ["#003399", "#FFFFFF"],
  FUL: ["#FFFFFF", "#111111"], HUL: ["#F5A12D", "#111111"], IPS: ["#3A64A3", "#FFFFFF"],
  LEE: ["#FFFFFF", "#1D428A"], LIV: ["#C8102E", "#FFFFFF"], MCI: ["#6CABDD", "#111111"],
  MUN: ["#DA291C", "#FFFFFF"], NEW: ["#241F20", "#FFFFFF"], NFO: ["#DD0000", "#FFFFFF"],
  SUN: ["#EB172B", "#FFFFFF"], TOT: ["#FFFFFF", "#132257"],
};
const NEUTRAL = ["#6B7280", "#FFFFFF"];
const NOT_READY = "🤖 บอทยังไม่ได้จัดทีมสำหรับนัดถัดไป ลองใหม่อีกครั้งนะ";
const FAILED = "🤖 โหลดทีมของบอทไม่สำเร็จ ลองใหม่อีกครั้งนะ";

const seen = new Set();

// ---- LINE ------------------------------------------------------------------

async function signedByLine(secret, body, signature) {
  try {
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret),
      { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
    const bytes = Uint8Array.from(atob(signature), (c) => c.charCodeAt(0));
    return await crypto.subtle.verify("HMAC", key, bytes, body);
  } catch {
    return false;
  }
}

async function displayName(groupId, userId, token) {
  try {
    const res = await fetch(`${LINE}/group/${groupId}/member/${userId}`,
      { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) return `(name unavailable, HTTP ${res.status})`;
    return (await res.json()).displayName;
  } catch {
    return "(name unavailable)";
  }
}

async function record(groupId, userId, token) {
  if (seen.has(userId)) return;
  seen.add(userId);
  console.log(`${await displayName(groupId, userId, token)} => "${userId}"`);
}

async function reply(replyToken, message, token) {
  try {
    const res = await fetch(`${LINE}/message/reply`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ replyToken, messages: [message] }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) console.error(`botpick reply failed (HTTP ${res.status})`);
  } catch {
    console.error("botpick reply failed");
  }
}

// ---- bot team --------------------------------------------------------------

async function getJson(path) {
  const res = await fetch(`${SITE}/data/bot/${path}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

/** The next gameweek whose deadline is still ahead, or null. */
export function upcomingGw(index, now) {
  const next = (index.gws ?? []).filter((g) => Date.parse(g.deadline) > now)
    .sort((a, b) => a.gw - b.gw)[0];
  return next?.gw ?? null;
}

export async function botpickMessage(now = Date.now()) {
  try {
    const gw = upcomingGw(await getJson("index.json"), now);
    if (gw === null) return { type: "text", text: NOT_READY };
    return flexMessage(await getJson(`${gw}.json`));
  } catch (e) {
    console.error(`botpick data failed (${e?.name ?? "Error"})`);
    return { type: "text", text: FAILED };
  }
}

const DAYS = ["อา.", "จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส."];
const MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];

/** Bangkok time (UTC+7, no daylight saving): "ส. 26 ธ.ค. 18:00". */
function bangkok(iso) {
  const t = new Date(Date.parse(iso) + 7 * 3600 * 1000);
  return `${DAYS[t.getUTCDay()]} ${t.getUTCDate()} ${MONTHS[t.getUTCMonth()]} ${t.toISOString().slice(11, 16)}`;
}

/** A club's opponents this gameweek: "LEE (H)", "LEE (H), FUL (A)", or "-" without a match. */
function opponents(team, d) {
  return d.fixtures.filter((f) => f.home === team || f.away === team)
    .map((f) => (f.home === team ? `${d.teams[f.away].short} (H)` : `${d.teams[f.home].short} (A)`))
    .join(", ") || "-";
}

const text = (t, size, color, extra = {}) => ({ type: "text", text: t, size, color, ...extra });
const box = (layout, contents, extra = {}) => ({ type: "box", layout, contents, ...extra });
const small = (t, color, extra = {}) =>
  text(t, "xxs", color, { align: "center", adjustMode: "shrink-to-fit", ...extra });

/** One player: club chip (C or V in its corner), name, opponent, expected points. */
function player(pick, d, onPitch) {
  const p = d.players.find((x) => x.el === pick.el);
  const club = d.teams[p.team].short;
  const [background, color] = CLUBS[club] ?? NEUTRAL;
  const xp = d.bot.xp[String(pick.el)].toFixed(1);
  const mark = pick.c ? ["C", YELLOW] : pick.vc ? ["V", SUB] : null;
  const chip = box("vertical", [small(club, color, { weight: "bold" })], {
    width: "36px", height: "26px", cornerRadius: "7px", justifyContent: "center",
    backgroundColor: background, borderWidth: "1px", borderColor: onPitch ? "#FFFFFF" : "#9CA3AF",
  });
  const corner = mark && box("vertical", [small(mark[0], "#111111", { weight: "bold" })], {
    position: "absolute", offsetTop: "0px", offsetEnd: "0px", width: "16px", height: "16px",
    cornerRadius: "8px", justifyContent: "center", backgroundColor: mark[1],
  });
  return box("vertical", [
    box("vertical", [chip, ...(corner ? [corner] : [])],
      { width: "50px", paddingTop: "4px", alignItems: "center" }),
    small(p.name, onPitch ? "#FFFFFF" : FG, { weight: "bold" }),
    small(opponents(p.team, d), onPitch ? PITCH_LIGHT : MUTED),
    small(pick.c ? `${xp} ×2` : xp, onPitch ? YELLOW : FG, { weight: "bold" }),
  ], { flex: 1, alignItems: "center" });
}

export function flexMessage(d) {
  const picks = d.squads["0"].picks;
  const posOf = (p) => d.players.find((x) => x.el === p.el).pos;
  const starters = picks.filter((p) => p.mult > 0);
  const bench = picks.filter((p) => p.mult === 0);
  const captain = d.players.find((x) => x.el === picks.find((p) => p.c).el).name;
  const predicted = d.bot.predicted.toFixed(1);
  const deadline = bangkok(d.bot.deadline);
  const label = "📊 ดูทีมบนเว็บ";
  const line = (list, onPitch) => box("horizontal", list.map((p) => player(p, d, onPitch)));
  return {
    type: "flex",
    altText: `🤖 บอทจัดทีม GW${d.gw} · กัปตัน ${captain} · คาดการณ์ ${predicted} แต้ม · เดดไลน์ ${deadline}`,
    contents: {
      type: "bubble",
      size: "giga",
      header: box("vertical", [
        box("horizontal", [
          text(`🤖 บอทจัดทีม GW${d.gw}`, "md", "#FFFFFF", { weight: "bold", flex: 1 }),
          text(`${predicted} แต้ม`, "md", YELLOW, { weight: "bold", flex: 0 }),
        ], { alignItems: "center" }),
        text(`⏰ ${deadline} · ${d.bot.formation} · £${(d.bot.cost / 10).toFixed(1)}m`, "xs", SUB,
          { margin: "xs" }),
      ], { backgroundColor: NAVY, paddingAll: "12px" }),
      body: box("vertical", [
        box("vertical", [1, 2, 3, 4].map((pos) =>
          line(starters.filter((p) => posOf(p) === pos), true)),
        { backgroundColor: PITCH, paddingAll: "6px", paddingTop: "8px", paddingBottom: "10px", spacing: "md" }),
        box("vertical", [
          text("ตัวสำรอง", "xxs", MUTED, { weight: "bold", align: "center" }),
          line(bench, false),
        ], { backgroundColor: PAGE, paddingAll: "6px", paddingTop: "8px" }),
      ], { paddingAll: "0px" }),
      footer: box("vertical", [
        box("vertical", [text(label, "sm", "#FFFFFF", { weight: "bold", align: "center" })], {
          backgroundColor: NAVY, cornerRadius: "8px", paddingAll: "8px",
          action: { type: "uri", label, uri: `${SITE}/?gw=${d.gw}&tab=bot&openExternalBrowser=1` },
        }),
      ], { backgroundColor: PAGE, paddingAll: "10px", paddingTop: "4px" }),
    },
  };
}

// ---- webhook ---------------------------------------------------------------

export default {
  async fetch(request, env, ctx) {
    if (request.method !== "POST") return new Response("ok");
    const body = await request.arrayBuffer();
    const signature = request.headers.get("x-line-signature") ?? "";
    if (!env.LINE_CHANNEL_SECRET || !await signedByLine(env.LINE_CHANNEL_SECRET, body, signature)) {
      return new Response("bad signature", { status: 401 });
    }
    const payload = await new Response(body).json();
    const token = env.LINE_CHANNEL_ACCESS_TOKEN;
    for (const { type, source, message, replyToken } of payload.events ?? []) {
      if (source?.type !== "group" || !source.groupId) continue;
      if (env.LINE_GROUP_ID && source.groupId !== env.LINE_GROUP_ID) continue;
      const mentioned = (message?.mention?.mentionees ?? []).filter((m) => !m.isSelf);
      for (const userId of [source.userId, ...mentioned.map((m) => m.userId)]) {
        if (userId) ctx.waitUntil(record(source.groupId, userId, token));
      }
      if (type === "message" && message?.type === "text" && replyToken
          && message.text.trim().toLowerCase() === "/botpick") {
        ctx.waitUntil(botpickMessage().then((m) => reply(replyToken, m, token)));
      }
    }
    return new Response("ok");
  },
};
