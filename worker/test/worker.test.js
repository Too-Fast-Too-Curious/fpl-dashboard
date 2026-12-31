import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import worker, { botpickMessage, coffeeCard, coffeeMessage, coffeeTable, compareGw, flexMessage, upcomingGw } from "../src/index.js";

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

function mockFetch(t, { fail, portrait = true, data = league() } = {}) {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    calls.push({ url: String(url), init });
    if (String(url).includes("api.line.me")) return Response.json({ displayName: "Someone" });
    if (fail) return new Response("", { status: 503 });
    if (String(url).endsWith(".jpg")) return new Response(null, { status: portrait ? 200 : 404 });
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
