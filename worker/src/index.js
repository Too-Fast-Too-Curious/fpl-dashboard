// fpl-line: LINE webhook. Collects user IDs in Workers Logs and answers /botpick
// (bot team), /botcoffeetable (season coffee ranking) and /botrecap26 (a manager's 2026).
// Secrets: LINE_CHANNEL_SECRET, LINE_CHANNEL_ACCESS_TOKEN.
// Optional: LINE_GROUP_ID. When set, events from any other group are ignored.
// Optional: LINE_MENTIONS (secret), JSON of FPL manager id -> LINE user id, the same value as the
// bot's GitHub secret. /botrecap26 needs it to know who asks and who is tagged.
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
      { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(TIMEOUT_MS) });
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
    if (!res.ok) console.error(`reply failed (HTTP ${res.status})`);
  } catch {
    console.error("reply failed");
  }
}

async function getJson(path) {
  const res = await fetch(`${SITE}/data/${path}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

// ---- bot team --------------------------------------------------------------

/** The next gameweek whose deadline is still ahead, or null. */
export function upcomingGw(index, now) {
  const next = (index.gws ?? []).filter((g) => Date.parse(g.deadline) > now)
    .sort((a, b) => a.gw - b.gw)[0];
  return next?.gw ?? null;
}

export async function botpickMessage(now = Date.now()) {
  try {
    const gw = upcomingGw(await getJson("bot/index.json"), now);
    if (gw === null) return { type: "text", text: NOT_READY };
    return flexMessage(await getJson(`bot/${gw}.json`));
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

// ---- coffee table ----------------------------------------------------------

const ZONE_SIZE = 3; // the top 3 drink free, the bottom 3 pay
const GREEN = "#16A34A", GREY = "#9CA3AF", RED = "#DC2626";
const HERO = "#0C6334"; // the portraits in web/public/line fade into this colour
const PORTRAIT = "140px";
const NO_COFFEE = "☕ ยังไม่มีสัปดาห์ที่จบ รอสรุปผล GW แรกก่อนนะ";
const COFFEE_FAILED = "☕ โหลดตารางกาแฟไม่สำเร็จ ลองใหม่อีกครั้งนะ";

/** Gameweek order, same as fpl/stats.py and web/src/lib/league.ts (tests/rank_cases.py). */
export function compareGw(a, b) {
  const [ac, av, ag] = a.tb ?? [0, 0, 0];
  const [bc, bv, bg] = b.tb ?? [0, 0, 0];
  return b.net - a.net || bc - ac || bv - av || bg - ag || b.raw - a.raw || a.id - b.id;
}

/** Cups per manager over the finished gameweeks, by balance (free minus paid), then free cups.
 *  Same counts and order as seasonSummary in web/src/lib/league.ts. */
export function coffeeTable(league) {
  const gw = league.last_notified_gw > 0
    ? Math.min(league.last_notified_gw, league.max_gw) : league.max_gw;
  const rows = new Map(league.managers.map((m) =>
    [m.id, { id: m.id, team: m.team_name, free: 0, even: 0, paid: 0 }]));
  for (let n = 1; n <= gw; n++) {
    league.managers.map((m) => ({ raw: 0, net: 0, ...m.history[n], id: m.id })).sort(compareGw)
      .forEach(({ id }, i, all) => {
        const zone = i < ZONE_SIZE ? "free" : i >= all.length - ZONE_SIZE ? "paid" : "even";
        rows.get(id)[zone] += 1;
      });
  }
  return { gw, rows: [...rows.values()].map((r) => ({ ...r, balance: r.free - r.paid }))
    .sort((a, b) => b.balance - a.balance || b.free - a.free || a.paid - b.paid) };
}

/** "+8", "0" or "-7". */
const signed = (n) => (n > 0 ? `+${n}` : String(n));

export async function coffeeMessage() {
  try {
    const table = coffeeTable(await getJson("league.json"));
    if (!table.gw || !table.rows.length) return { type: "text", text: NO_COFFEE };
    return coffeeCard(table, await portraitUrl(table.rows[0].id));
  } catch (e) {
    console.error(`coffee data failed (${e?.name ?? "Error"})`);
    return { type: "text", text: COFFEE_FAILED };
  }
}

/** Published portrait of a manager, or "" when there is none. */
async function portraitUrl(id) {
  const url = `${SITE}/line/${id}.jpg`;
  try {
    const res = await fetch(url, { method: "HEAD", signal: AbortSignal.timeout(TIMEOUT_MS) });
    return res.ok ? url : "";
  } catch {
    return "";
  }
}

/** The manager with the best balance, on green, with the portrait on the right if there is one. */
function coffeeHero(row, portrait) {
  const picture = portrait && box("vertical",
    [{ type: "image", url: portrait, size: "full", aspectRatio: "1:1", aspectMode: "cover" }],
    { position: "absolute", offsetTop: "0px", offsetEnd: "0px", width: PORTRAIT, height: PORTRAIT });
  return box("vertical", [
    ...(picture ? [picture] : []), // first, so the text is drawn over its faded edge
    text("👑 เจ้าแห่งกาแฟฟรี", "xs", YELLOW, { weight: "bold" }),
    text(row.team, "lg", "#FFFFFF", { weight: "bold", wrap: true, maxLines: 2 }),
    { type: "text", color: "#FFFFFF", contents: [
      { type: "span", text: signed(row.balance), size: "3xl", weight: "bold" },
      { type: "span", text: " แก้ว ☕", size: "sm", weight: "bold" }] },
  ], { backgroundColor: HERO, cornerRadius: "14px", paddingAll: "12px", spacing: "xs",
    ...(picture ? { height: PORTRAIT, paddingEnd: "110px", justifyContent: "center" } : {}) });
}

/** One manager: rank, team, a free/even/paid bar, and the balance. */
function coffeeRow(row, i) {
  const bar = [[row.free, GREEN], [row.even, GREY], [row.paid, RED]].filter(([n]) => n > 0)
    .map(([n, color]) => box("vertical", [], { flex: n, height: "6px", backgroundColor: color }));
  return box("horizontal", [
    box("vertical", [text(["🥇", "🥈", "🥉"][i] ?? String(i + 1), "md", MUTED,
      { weight: "bold", align: "center" })], { width: "26px", flex: 0 }),
    box("vertical", [
      text(row.team, "sm", FG, { weight: "bold" }),
      box("horizontal", bar, { cornerRadius: "3px", margin: "sm" }),
      text(`ฟรี ${row.free} · เสมอตัว ${row.even} · จ่าย ${row.paid}`, "xxs", MUTED, { margin: "sm" }),
    ], { flex: 1 }),
    text(`☕ ${signed(row.balance)}`, "lg", row.balance > 0 ? GREEN : row.balance < 0 ? RED : MUTED, { weight: "bold", align: "end", flex: 0 }),
  ], { alignItems: "center", spacing: "md", backgroundColor: "#FFFFFF", cornerRadius: "8px",
    borderWidth: "1px", borderColor: "#E5E7EB", paddingAll: "8px" });
}

export function coffeeCard({ gw, rows }, portrait = "") {
  const label = "📊 ดูตารางกาแฟบนเว็บ";
  const most = Math.max(...rows.map((r) => r.paid));
  const sponsors = rows.filter((r) => r.paid === most).map((r) => r.team).join(", ");
  return {
    type: "flex",
    altText: `☕ ตารางกาแฟ GW1–${gw} · ${rows.slice(0, 3)
      .map((r, i) => `${i + 1}. ${r.team} ${signed(r.balance)} แก้ว`).join(" · ")}`,
    contents: {
      type: "bubble",
      size: "mega",
      header: box("vertical", [
        text("☕ ตารางกาแฟ", "lg", "#FFFFFF", { weight: "bold" }),
        text(`กินฟรี − จ่าย · GW1–${gw}`, "xs", SUB, { margin: "xs" }),
      ], { backgroundColor: NAVY, paddingAll: "12px" }),
      body: box("vertical", [
        coffeeHero(rows[0], portrait),
        ...rows.map(coffeeRow),
        ...(most > 0 ? [text(`💸 สปอนเซอร์ใหญ่: ${sponsors} (จ่าย ${most} แก้ว)`, "xs", "#B91C1C",
          { weight: "bold", wrap: true, margin: "md" })] : []),
      ], { backgroundColor: PAGE, paddingAll: "12px", spacing: "sm" }),
      footer: box("vertical", [
        box("vertical", [text(label, "sm", "#FFFFFF", { weight: "bold", align: "center" })], {
          backgroundColor: NAVY, cornerRadius: "8px", paddingAll: "10px",
          action: { type: "uri", label, uri: `${SITE}/?tab=season&openExternalBrowser=1` },
        }),
      ], { backgroundColor: PAGE, paddingAll: "12px", paddingTop: "0px" }),
    },
  };
}

// ---- recap -----------------------------------------------------------------

const RECAP_YEAR = 2026;
const RECAP_HERO = "190px"; // the green block, filled to its full height by the square portrait
// "/botrecap26", then nothing, a tag or a team name.
const RECAP_COMMAND = /^\/botrecap26(?=$|[\s@])\s*(.*)$/is;
const RECAP_FAILED = "🎬 โหลดรีแคปไม่สำเร็จ ลองใหม่อีกครั้งนะ";
const RECAP_WHO = "🎬 บอทยังไม่รู้ว่าคุณคือทีมไหน ลองพิมพ์ /botrecap26 ตามด้วยชื่อทีม";
const RECAP_NOT_FOUND = "🎬 หาทีมนี้ไม่เจอ ลองพิมพ์ /botrecap26 ตามด้วยชื่อทีม";
// Same texts as recap.t.* in locales/web/th.json: two title lines and the joke under them.
export const TITLES = {
  free: ["เจ้าแห่ง", "กาแฟฟรี", "เพื่อนเลี้ยงจนเกรงใจ (มั้ง)"],
  sponsor: ["สปอนเซอร์", "กาแฟหลัก", "ร้านกาแฟควรทำบัตรสมาชิกให้"],
  armband: ["กัปตัน", "ผิดคน", "ปลอกแขนอยู่ผิดแขนทั้งปี"],
  captain: ["เซียน", "กัปตัน", "มองตาก็รู้ว่าใครจะยิง"],
  bench: ["เศรษฐี", "ม้านั่ง", "รวยแต้ม แต่ใช้ไม่ได้"],
  hits: ["สายเปย์", "ค่าโอน", "กดก่อน คิดทีหลัง"],
  record: ["ระเบิดลง", "ครั้งเดียวจำ", "สัปดาห์นั้นเล่าได้ถึงลูกหลาน"],
  cold: ["หนาว", "สุดขั้ว", "สัปดาห์นั้นเราไม่พูดถึงกัน"],
  blanks: ["ตัวจริง", "ตัวปลิว", "ลงสนามครบ แต้มไม่ครบ"],
  cards: ["หัวหน้า", "แก๊งใบเหลือง", "ทีมนี้เน้นหนัก ไม่เน้นแต้ม"],
  bot: ["พ่ายแพ้", "ต่อ AI", "หุ่นยนต์ฝากความคิดถึง"],
  trader: ["นายหน้า", "ค้านักเตะ", "เปิดตลาดทุกสัปดาห์"],
  sold: ["ขายปุ๊บ", "ยิงปั๊บ", "{name} ฝากขอบคุณที่ปล่อยไป"],
  thrifty: ["สายประหยัด", "ไม่จ่ายสักแต้ม", "ย้ายทั้งปี ไม่โดนหักเลย"],
  flop: ["รักแท้", "แพ้ {name}", "ไม่ทำแต้มก็ยังส่งลง เพราะใจมันรัก"],
  almost: ["เกือบได้", "กินฟรี", "อีกนิดเดียวจริงๆ"],
  cheater: ["ปากบอก {own}", "ใจให้ {club}", "แฟนบอล {own} ฝากถามว่าคบกันกี่เดือนแล้ว"],
  loyal: ["รัก {own}", "หวังแต่ง", "ทีมจริงกับทีมแฟนตาซี คือทีมเดียวกัน"],
  addict: ["ศาสดา", "ลัทธิ {captain}", "ถามกี่ทีก็ตอบชื่อเดิม"],
  boss: ["เจ้าหนี้", "ทั้งลีก", "เจอใครก็ชนะมากกว่าแพ้"],
  bridesmaid: ["เพื่อนเจ้าสาว", "ตลอดกาล", "ทั้งปียังไม่เคยได้ที่ 1 สักสัปดาห์"],
  tiebreak: ["อกหัก", "เพราะเศษ", "แต้มเท่ากันแท้ๆ แต่ต้องจ่าย"],
  rollercoaster: ["รถไฟเหาะ", "ตีลังกา", "ขึ้นสุด ลงสุด ไม่หยุดที่คำว่าพอดี"],
  calm: ["นิ่งกว่า", "น้ำในแก้ว", "หัวใจเต้นเท่าเดิมทุกสัปดาห์"],
  undecided: ["สายมู", "เสี่ยงทายกัปตัน", "เปลี่ยนคนบ่อยกว่าเปลี่ยนรหัสผ่าน"],
  floating: ["ลอยตัว", "เหนือกาแฟ", "ไม่ได้กินฟรี แต่ก็ไม่ต้องจ่าย"],
  prey: ["ขวัญใจ", "นักล่า", "ใครๆ ก็อยากเจอ เพราะเจอแล้วชนะ"],
  regular: ["เจ้ามือ", "ต่อเนื่อง", "จ่ายติดกันจนบาริสต้าจำหน้าได้"],
};

/** LINE user id -> FPL manager id, from the LINE_MENTIONS secret. Its value is never logged. */
export function managersByUser(raw) {
  if (!raw?.trim()) return new Map();
  try {
    return new Map(Object.entries(JSON.parse(raw)).map(([id, user]) => [user, id]));
  } catch {
    console.error("LINE_MENTIONS is not valid JSON");
    return new Map();
  }
}

/** The manager whose team name is `name`, or the only one whose name contains it. */
export function findTeam(managers, name) {
  const norm = (v) => v.normalize("NFC").trim().replace(/^@/, "").toLowerCase();
  const wanted = norm(name);
  if (!wanted) return null;
  const all = Object.values(managers);
  const exact = all.filter((m) => norm(m.team_name) === wanted);
  const found = exact.length ? exact : all.filter((m) => norm(m.team_name).includes(wanted));
  return found.length === 1 ? found[0] : null;
}

/** Who asks (sender) and whose recap: the tagged person, the team named, or the sender. */
async function recapMessage({ args, message, source, env }) {
  try {
    const { managers } = await getJson(`recap/${RECAP_YEAR}.json`);
    const byUser = managersByUser(env.LINE_MENTIONS);
    const sender = managers[byUser.get(source.userId)];
    const tagged = (message.mention?.mentionees ?? []).find((m) => !m.isSelf && m.userId);
    const target = managers[byUser.get(tagged?.userId)] ?? (args ? findTeam(managers, args) : sender);
    if (!target) return { type: "text", text: args ? RECAP_NOT_FOUND : RECAP_WHO };
    const own = target === sender || (tagged && tagged.userId === source.userId);
    const asker = own ? "" : sender?.team_name
      ?? await askerName(source.groupId, source.userId, env.LINE_CHANNEL_ACCESS_TOKEN);
    const title = target.titles[Math.floor(Math.random() * target.titles.length)];
    return recapCard(target, title, { own, asker, count: Object.keys(managers).length,
      portrait: await portraitUrl(target.id) });
  } catch (e) {
    console.error(`recap data failed (${e?.name ?? "Error"})`);
    return { type: "text", text: RECAP_FAILED };
  }
}

/** LINE display name of someone the secret does not list, or "" when LINE does not give it. */
async function askerName(groupId, userId, token) {
  if (!userId) return "";
  const name = await displayName(groupId, userId, token);
  return !name || name.startsWith("(name unavailable") ? "" : name;
}

/** The title's three texts with the manager's own names filled in. */
export function titleText(id, m) {
  const slots = { name: (id === "sold" ? m.sold?.out[0].name : m.flop.name) ?? "", club: m.fan.club,
    own: m.own_club ?? "", captain: m.captains[0].name };
  return TITLES[id].map((s) => s.replace(/\{(\w+)\}/g, (_, k) => slots[k]));
}

export function recapCard(m, title, { own = false, asker = "", count, portrait = "" }) {
  const [first, second, joke] = titleText(title, m);
  const label = "🎬 ดูรีแคปเต็ม";
  const balance = m.free - m.paid;
  const who = own ? "🙋 รีแคปของคุณเอง" : asker ? `👀 ${asker} ขอส่อง` : "👀 มีคนขอส่อง";
  const picture = portrait && box("vertical",
    [{ type: "image", url: portrait, size: "full", aspectRatio: "1:1", aspectMode: "cover" }],
    { position: "absolute", offsetTop: "0px", offsetEnd: "0px", width: RECAP_HERO, height: RECAP_HERO });
  const stat = (value, name) => box("vertical", [
    text(value, "xl", YELLOW, { weight: "bold", align: "center" }),
    text(name, "xxs", SUB, { align: "center" })], { flex: 1 });
  return {
    type: "flex",
    altText: `🎬 รีแคป ${RECAP_YEAR} ของ ${m.team_name} · ฉายา: ${first}${second}`,
    contents: {
      type: "bubble",
      size: "mega",
      header: box("vertical", [
        text(`RECAP ${RECAP_YEAR}!`, "xl", YELLOW, { weight: "bold", style: "italic" }),
        text(who, "xs", SUB, { margin: "xs" }),
      ], { backgroundColor: NAVY, paddingAll: "12px" }),
      body: box("vertical", [
        box("vertical", [
          ...(picture ? [picture] : []), // first, so the text is drawn over its faded edge
          text(m.team_name, "sm", "#FFFFFF", { weight: "bold", wrap: true, maxLines: 2 }),
          text("👑 ฉายาแห่งปี", "xs", YELLOW, { weight: "bold", margin: "md" }),
          text(first, "xl", "#FFFFFF", { weight: "bold", wrap: true }),
          text(second, "xl", "#FFFFFF", { weight: "bold", wrap: true }),
        ], { backgroundColor: HERO, paddingAll: "14px", justifyContent: "center",
          ...(picture ? { height: RECAP_HERO, paddingEnd: "110px" } : {}) }),
        box("vertical", [text(`“${joke}”`, "sm", "#FFFFFF", { wrap: true, align: "center" })],
          { backgroundColor: NAVY, paddingAll: "12px", paddingBottom: "0px" }),
        box("horizontal", [stat(`${m.place}/${count}`, "อันดับ"), stat(String(m.points), "แต้มรวม"),
          stat(signed(balance), "แก้วกาแฟ")], { backgroundColor: NAVY, paddingAll: "10px" }),
      ], { paddingAll: "0px" }),
      footer: box("vertical", [
        box("vertical", [text(label, "sm", "#111111", { weight: "bold", align: "center" })], {
          backgroundColor: YELLOW, cornerRadius: "8px", paddingAll: "10px",
          action: { type: "uri", label, uri: `${SITE}/?p=${m.id}&recap=1&openExternalBrowser=1` },
        }),
      ], { backgroundColor: NAVY, paddingAll: "12px", paddingTop: "4px" }),
    },
  };
}

// ---- webhook ---------------------------------------------------------------

const COMMANDS = { "/botpick": () => botpickMessage(), "/botcoffeetable": () => coffeeMessage() };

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
      if (type !== "message" || message?.type !== "text" || !replyToken) continue;
      const command = message.text.trim().toLowerCase();
      if (Object.hasOwn(COMMANDS, command)) {
        ctx.waitUntil(COMMANDS[command]().then((m) => reply(replyToken, m, token)));
      }
      const recap = RECAP_COMMAND.exec(message.text.trim());
      if (recap) {
        ctx.waitUntil(recapMessage({ args: recap[1], message, source, env })
          .then((m) => reply(replyToken, m, token)));
      }
    }
    return new Response("ok");
  },
};
