import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import worker, { botpickMessage, coffeeCard, coffeeMessage, coffeeTable, compareGw, findTeam, flexMessage, managersByUser,
  recapCard, titleText, TITLES, upcomingGw } from "../src/index.js";

const SECRET = "test-secret";
const DEADLINE = "2099-12-26T11:00:00Z";
const NOW = Date.parse("2099-12-24T00:00:00Z");
const INDEX = { gws: [{ gw: 18, deadline: "2099-12-29T18:00:00Z" }, { gw: 17, deadline: DEADLINE },
  { gw: 16, deadline: "2000-12-19T11:00:00Z" }] };

// Synthetic 3-5-2 team: clubs 1-3; club 3 has no match, club 1 has two.
function doc() {
  const pos = [1, 2, 2, 2, 3, 3, 3, 3, 3, 4, 4, 1, 4, 2, 2];
  return {
    gw: 17,
    teams: { 1: { short: "AAA" }, 2: { short: "BBB" }, 3: { short: "CCC" } },
    fixtures: [{ ko: "2099-12-26T17:30:00Z", home: 1, away: 2 }, { ko: null, home: 2, away: 1 }],
    players: pos.map((p, i) => ({ el: i + 1, name: `Player ${i + 1}`, team: (i % 3) + 1, pos: p })),
    squads: { 0: { picks: pos.map((_, i) => ({ el: i + 1, c: i === 9, vc: i === 4, mult: i === 9 ? 2 : i < 11 ? 1 : 0 })) } },
    bot: { deadline: DEADLINE, formation: "3-5-2", cost: 998, predicted: 60,
      xp: Object.fromEntries(pos.map((_, i) => [i + 1, 5])) },
  };
}

// Synthetic league of 8: GW1 ranks 1..8, GW2 ranks 8..1, GW3 like GW1, GW4 is still live.
function league(extra = {}) {
  const gw = (net) => ({ raw: net, hit: 0, net, total: 0 });
  return { max_gw: 4, last_notified_gw: 3, managers: [1, 2, 3, 4, 5, 6, 7, 8].map((id) => ({
    id, team_name: `Team ${id}`, player_name: `Manager ${id}`,
    history: { 1: gw(90 - id), 2: gw(50 + id), 3: gw(90 - id), 4: gw(50 + id) } })), ...extra };
}

// Synthetic recap of three teams; each has one title, so the draw is known.
const recapManager = (id, team_name, title) => ({ id, team_name, titles: [title], place: id, points: 1000 - id,
  free: 4, paid: 9, flop: { name: "Flop" }, fan: { club: "AAA" }, own_club: "BBB", captains: [{ name: "Skipper" }],
  sold: { out: [{ name: "Gone" }] } });
const RECAP = { managers: { 1: recapManager(1, "Alpha", "free"), 2: recapManager(2, "Beta Town", "sold"),
  3: recapManager(3, "Beta City", "cheater") } };
const LINKS = { LINE_MENTIONS: JSON.stringify({ 1: "U1", 2: "U2" }) };

function mockFetch(t, { fail, portrait = true, data = league(), name = "Someone" } = {}) {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    calls.push({ url: String(url), init });
    if (String(url).includes("api.line.me")) return name ? Response.json({ displayName: name }) : new Response("", { status: 404 });
    if (fail) return new Response("", { status: 503 });
    if (String(url).endsWith(".jpg")) return new Response(null, { status: portrait ? 200 : 404 });
    if (String(url).endsWith("/data/recap/2026.json")) return Response.json(RECAP);
    if (String(url).endsWith("/data/league.json")) return Response.json(data);
    return Response.json(String(url).endsWith("index.json") ? INDEX : doc());
  });
  t.mock.method(console, "log", () => {});
  t.mock.method(console, "error", () => {});
  return calls;
}

async function send(events, env = {}, signature) {
  const body = JSON.stringify({ events });
  const jobs = [];
  const res = await worker.fetch(new Request("https://worker.test/", { method: "POST", body, headers: {
    "x-line-signature": signature ?? createHmac("sha256", SECRET).update(body).digest("base64") } }),
  { LINE_CHANNEL_SECRET: SECRET, LINE_CHANNEL_ACCESS_TOKEN: "test-token", ...env },
  { waitUntil: (p) => jobs.push(p) });
  await Promise.all(jobs);
  return res;
}
const said = (text, extra = {}) => ({ type: "message", replyToken: "r1",
  source: { type: "group", groupId: "G1", userId: "U1" }, message: { type: "text", text }, ...extra });
const replies = (calls) => calls.filter((c) => c.url.endsWith("/message/reply"));

test("/botpick replies once with the upcoming gameweek card", async (t) => {
  const calls = mockFetch(t);
  assert.equal((await send([said(" /BotPick ")])).status, 200);
  assert.equal(replies(calls).length, 1);
  const sent = JSON.parse(replies(calls)[0].init.body);
  assert.equal(sent.replyToken, "r1");
  assert.equal(sent.messages[0].type, "flex");
  assert.ok(calls.some((c) => c.url.endsWith("/data/bot/17.json")));
});

test("other messages get no reply", async (t) => {
  const calls = mockFetch(t);
  await send([said("hello"), said("what is /botpick"), said("/botpicks"), said("/botcoffee"), said("constructor"),
    { type: "message", replyToken: "r", source: { type: "group", groupId: "G1" }, message: { type: "sticker" } }]);
  assert.equal(replies(calls).length, 0);
});

test("a bad signature is refused and does nothing", async (t) => {
  const calls = mockFetch(t);
  assert.equal((await send([said("/botpick")], {}, "bad")).status, 401);
  assert.equal(calls.length, 0);
});

test("LINE_GROUP_ID limits the Worker to one group", async (t) => {
  const calls = mockFetch(t);
  await send([said("/botpick")], { LINE_GROUP_ID: "G2" });
  assert.equal(calls.length, 0);
  await send([said("/botpick")], { LINE_GROUP_ID: "G1" });
  assert.equal(replies(calls).length, 1);
});

test("user IDs are still collected, message text is never logged", async (t) => {
  mockFetch(t);
  await send([said("private words", { source: { type: "group", groupId: "G1", userId: "U-new" } })]);
  const logged = console.log.mock.calls.map((c) => c.arguments.join(" ")).join("\n");
  assert.match(logged, /Someone => "U-new"/);
  assert.doesNotMatch(logged, /private words/);
});

test("the upcoming gameweek is the nearest deadline still ahead", () => {
  assert.equal(upcomingGw(INDEX, NOW), 17);
  assert.equal(upcomingGw(INDEX, Date.parse(DEADLINE)), 18);
  assert.equal(upcomingGw({ gws: [] }, NOW), null);
});

test("no pick yet and a site failure answer with text", async (t) => {
  mockFetch(t);
  assert.equal((await botpickMessage(Date.parse("2100-02-01T00:00:00Z"))).type, "text");
  t.mock.restoreAll();
  mockFetch(t, { fail: true });
  assert.equal((await botpickMessage(NOW)).type, "text");
});

test("the card shows 15 players, captain, two matches, none, and Thai deadline", () => {
  const m = flexMessage(doc());
  const s = JSON.stringify(m);
  for (let i = 1; i <= 15; i++) assert.ok(s.includes(`"Player ${i}"`));
  assert.ok(s.includes("5.0 ×2"));
  assert.ok(s.includes('"BBB (H), BBB (A)"'));
  assert.ok(s.includes('"text":"-"'));
  assert.ok(s.includes("£99.8m"));
  const pitch = m.contents.body.contents[0].contents;
  assert.deepEqual(pitch.map((r) => r.contents.length), [1, 3, 5, 2]);
  assert.equal(m.contents.body.contents[1].contents[1].contents.length, 4);
  assert.match(m.altText, /กัปตัน Player 10 .* 26 ธ\.ค\. 18:00/);
  assert.ok(Buffer.byteLength(JSON.stringify(m.contents)) < 30000);
  assert.ok(m.altText.length < 400);
});

test("the card is the same as the bot's (fpl/squadcard.py)", () => {
  const read = (path) => JSON.parse(readFileSync(new URL(`../../tests/${path}`, import.meta.url)));
  assert.deepEqual(flexMessage(read("fixtures/squad-doc.json")), read("golden/squad-card.json"));
});

test("/botcoffeetable replies once with the coffee card", async (t) => {
  const calls = mockFetch(t);
  await send([said(" /BotCoffeeTable ")]);
  assert.equal(replies(calls).length, 1);
  const [m] = JSON.parse(replies(calls)[0].init.body).messages;
  assert.equal(m.type, "flex");
  assert.ok(JSON.stringify(m).includes("/line/1.jpg"));
});

test("coffee cups count finished gameweeks only, best balance first", () => {
  const { gw, rows } = coffeeTable(league());
  assert.equal(gw, 3);
  assert.deepEqual(rows.map((r) => [r.id, r.free, r.even, r.paid, r.balance]), [
    [1, 2, 0, 1, 1], [2, 2, 0, 1, 1], [3, 2, 0, 1, 1], [4, 0, 3, 0, 0], [5, 0, 3, 0, 0],
    [6, 1, 0, 2, -1], [7, 1, 0, 2, -1], [8, 1, 0, 2, -1]]);
});

test("a manager with no record for a gameweek counts as zero points", () => {
  const data = league({ last_notified_gw: 1 });
  data.managers[0].history = {};
  assert.equal(coffeeTable(data).rows.find((r) => r.id === 1).paid, 1);
});

test("gameweek order matches the shared cases (tests/rank_cases.py)", () => {
  const source = readFileSync(new URL("../../tests/rank_cases.py", import.meta.url), "utf8");
  const list = source.slice(source.indexOf("CASES = [") + 8)
    .replaceAll("None", "null").replaceAll("(", "[").replaceAll(")", "]").replace(/,(\s*\])/g, "$1");
  const cases = JSON.parse(list);
  assert.ok(cases.length >= 6);
  for (const [name, rows, order] of cases) {
    const sorted = rows.map(([id, raw, hit, tb]) => ({ id, raw, net: raw - hit, tb })).sort(compareGw);
    assert.deepEqual(sorted.map((r) => r.id), order, name);
  }
});

test("the coffee card lists everyone, has no zero-width bar, and works without a portrait", () => {
  const m = coffeeCard(coffeeTable(league()));
  const s = JSON.stringify(m);
  for (let i = 1; i <= 8; i++) assert.ok(s.includes(`"Team ${i}"`));
  assert.ok(!s.includes('"type":"image"'));
  assert.ok(s.includes("Team 6, Team 7, Team 8 (จ่าย 2 แก้ว)"));
  const bars = m.contents.body.contents.slice(1, 9).map((r) => r.contents[1].contents[1].contents);
  assert.deepEqual(bars.map((b) => b.map((x) => x.flex)),
    [[2, 1], [2, 1], [2, 1], [3], [3], [1, 2], [1, 2], [1, 2]]);
  const cups = m.contents.body.contents.slice(1, 9).map((r) => [r.contents[2].text, r.contents[2].color]);
  assert.deepEqual([cups[0], cups[3], cups[7]],
    [["☕ +1", "#16A34A"], ["☕ 0", "#6B7280"], ["☕ -1", "#DC2626"]]);
  assert.match(m.altText, /GW1–3 · 1\. Team 1 \+1 แก้ว/);
  assert.ok(Buffer.byteLength(JSON.stringify(m.contents)) < 30000);
});

test("coffee: missing portrait, no finished gameweek, and a site failure", async (t) => {
  mockFetch(t, { portrait: false });
  assert.ok(!JSON.stringify(await coffeeMessage()).includes(".jpg"));
  t.mock.restoreAll();
  mockFetch(t, { data: league({ max_gw: 0, last_notified_gw: 0 }) });
  assert.equal((await coffeeMessage()).type, "text");
  t.mock.restoreAll();
  mockFetch(t, { fail: true });
  assert.equal((await coffeeMessage()).type, "text");
});

/** Sends one message as U1 (or `userId`) and returns the bot's answer. */
async function ask(t, text, { tag, userId = "U1", env = LINKS, ...mock } = {}) {
  const calls = mockFetch(t, mock);
  const mention = tag && { mentionees: [{ index: 12, length: 5, type: "user", userId: tag }] };
  await send([said(text, { source: { type: "group", groupId: "G1", userId }, message: { type: "text", text, mention } })], env);
  assert.equal(replies(calls).length, 1);
  const [m] = JSON.parse(replies(calls)[0].init.body).messages;
  t.mock.restoreAll();
  return { m, s: JSON.stringify(m) };
}

test("/botrecap26 alone answers with the sender's own recap", async (t) => {
  const { m, s } = await ask(t, " /BotRecap26 ");
  assert.equal(m.type, "flex");
  assert.match(m.altText, /Alpha/);
  assert.ok(s.includes("รีแคปของคุณเอง"));
  assert.ok(s.includes("?p=1&recap=1&openExternalBrowser=1"));
  assert.ok(s.includes("/line/1.jpg"));
});

test("a tag or a team name asks for someone else, and the card says who asked", async (t) => {
  for (const [text, tag] of [["/botrecap26 @Bee", "U2"], ["/botrecap26@Bee", "U2"], ["/botrecap26 beta town"], ["/botrecap26 Town"]]) {
    const { m, s } = await ask(t, text, { tag });
    assert.match(m.altText, /Beta Town/, text);
    assert.ok(s.includes("Alpha ขอส่อง"), text);
  }
  assert.ok((await ask(t, "/botrecap26 alpha")).s.includes("รีแคปของคุณเอง"));
});

test("an asker who is not linked is shown by LINE name, or without a name", async (t) => {
  assert.ok((await ask(t, "/botrecap26 alpha", { userId: "U9" })).s.includes("Someone ขอส่อง"));
  assert.ok((await ask(t, "/botrecap26 alpha", { userId: "U9", name: null })).s.includes("มีคนขอส่อง"));
});

test("recap: unknown people and teams, a broken secret and a site failure answer with text", async (t) => {
  const cases = [["/botrecap26", { userId: "U9" }, /ยังไม่รู้ว่าคุณ/], ["/botrecap26", { env: {} }, /ยังไม่รู้ว่าคุณ/],
    ["/botrecap26", { env: { LINE_MENTIONS: "{oops U1" } }, /ยังไม่รู้ว่าคุณ/],
    ["/botrecap26 @Cee", { tag: "U9" }, /หาทีมนี้ไม่เจอ/], ["/botrecap26 beta", {}, /หาทีมนี้ไม่เจอ/],
    ["/botrecap26", { fail: true }, /ไม่สำเร็จ/]];
  for (const [text, options, expected] of cases) {
    const { m } = await ask(t, text, options);
    assert.equal(m.type, "text");
    assert.match(m.text, expected);
    assert.doesNotMatch(m.text, /U\d/);
  }
});

test("messages that only look like the recap command get no reply", async (t) => {
  const calls = mockFetch(t);
  await send([said("/botrecap2"), said("/botrecap267"), said("see /botrecap26")], LINKS);
  assert.equal(replies(calls).length, 0);
});

test("the recap card only uses box properties that LINE accepts", () => {
  // https://developers.line.biz/en/reference/messaging-api/#box : one unknown property and LINE refuses the card.
  const known = new Set(["type", "layout", "contents", "flex", "backgroundColor", "cornerRadius", "width", "height",
    "paddingAll", "paddingTop", "paddingBottom", "paddingEnd", "margin", "justifyContent", "position", "offsetTop", "offsetEnd", "action"]);
  const walk = (node) => {
    if (node.type === "box") for (const key of Object.keys(node)) assert.ok(known.has(key), key);
    for (const child of node.contents ?? []) walk(child);
  };
  const { contents } = recapCard(RECAP.managers[1], "free", { count: 3, portrait: "https://x.test/a.jpg" });
  for (const part of [contents.header, contents.body, contents.footer]) walk(part);
});

test("a broken LINE_MENTIONS value is never logged", (t) => {
  t.mock.method(console, "error", () => {});
  assert.equal(managersByUser('{"1": "U-private').size, 0);
  assert.doesNotMatch(JSON.stringify(console.error.mock.calls.map((c) => c.arguments)), /private/);
});

test("a team name must match one team", () => {
  assert.equal(findTeam(RECAP.managers, "beta"), null);
  assert.equal(findTeam(RECAP.managers, "@"), null);
  assert.equal(findTeam(RECAP.managers, "@ALPHA").id, 1);
});

test("titles are the web's Thai texts and fill in for every published manager", () => {
  const read = (path) => JSON.parse(readFileSync(new URL(`../../${path}`, import.meta.url)));
  const { strings } = read("locales/web/th.json");
  const ids = Object.keys(strings).filter((k) => /^recap\.t\.\w+\.a$/.test(k)).map((k) => k.split(".")[2]);
  assert.deepEqual(Object.keys(TITLES).sort(), ids.sort());
  for (const id of ids) assert.deepEqual(TITLES[id], ["a", "b", "sub"].map((p) => strings[`recap.t.${id}.${p}`]));
  const { managers } = read("data/recap/2026.json");
  for (const m of Object.values(managers)) {
    for (const id of m.titles) {
      assert.ok(titleText(id, m).every((s) => s && !/[{}]|undefined/.test(s)), id);
      const card = recapCard(m, id, { count: 8, asker: "A", portrait: "https://x.test/a.jpg" });
      assert.ok(card.altText.length < 400);
      assert.ok(Buffer.byteLength(JSON.stringify(card.contents)) < 30000);
    }
  }
});
