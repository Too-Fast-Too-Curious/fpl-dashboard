import json
import os
import random
import urllib.request

FPL_LEAGUE_ID = os.environ.get("FPL_LEAGUE_ID")
LINE_TOKEN = os.environ.get("LINE_CHANNEL_ACCESS_TOKEN")
LINE_TARGET_ID = os.environ.get("LINE_TARGET_ID")
DATA_FILE = "data.json"
DASHBOARD_URL = "https://pksng.github.io/fpl-dashboard/"


def fetch_json(url):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=30) as resp:
        return json.loads(resp.read().decode("utf-8"))


def send_line_message(text):
    if not LINE_TOKEN or not LINE_TARGET_ID:
        print("Missing LINE credentials, skipping LINE push.")
        return
    url = "https://api.line.me/v2/bot/message/push"
    payload = {
        "to": LINE_TARGET_ID,
        "messages": [{"type": "text", "text": text}],
    }
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {LINE_TOKEN}",
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        print(f"LINE push status: {resp.status}")


def load_existing_data():
    if os.path.exists(DATA_FILE):
        with open(DATA_FILE, "r", encoding="utf-8") as f:
            return json.load(f)
    return {}


def compute_live_gw_scores(gw, managers):
    """Calculate current live net points for each manager during an active GW."""
    live_data = fetch_json(f"https://fantasy.premierleague.com/api/event/{gw}/live/")
    points_map = {
        el["id"]: el["stats"]["total_points"] for el in live_data.get("elements", [])
    }

    results = []
    for m in managers:
        picks_data = fetch_json(
            f"https://fantasy.premierleague.com/api/entry/{m['id']}/event/{gw}/picks/"
        )
        entry_hist = picks_data.get("entry_history", {})
        hit = entry_hist.get("event_transfers_cost", 0)
        active_chip = picks_data.get("active_chip")

        raw_live = 0
        for pick in picks_data.get("picks", []):
            # Bench boost counts all 15; otherwise count starting 11 (position <= 11)
            if active_chip == "bboost" or pick["position"] <= 11:
                raw_live += points_map.get(pick["element"], 0) * pick["multiplier"]

        results.append(
            {
                "id": m["id"],
                "team_name": m["team_name"],
                "player_name": m["player_name"],
                "raw": raw_live,
                "hit": hit,
                "net": raw_live - hit,
            }
        )

    results.sort(key=lambda x: (x["net"], x["raw"]), reverse=True)
    return results


def build_mid_gw_thai_message(gw, finished_count, total_fixtures, ranked):
    leader = ranked[0]
    last = ranked[-1]
    remaining = total_fixtures - finished_count

    openers = [
        f"☕ อัปเดตวงกาแฟ GW{gw} (จบไป {finished_count}/{total_fixtures} คู่)",
        f"🌅 เช็กชื่อคอกาแฟเช้านี้! GW{gw} (เตะจบ {finished_count}/{total_fixtures} คู่)",
        f"🔥 รายงานสถานการณ์โต๊ะกาแฟ GW{gw} ({finished_count}/{total_fixtures} คู่)",
    ]

    banter_lines = [
        f"👑 จ่าฝูงชั่วคราวอย่าง {leader['team_name']} ({leader['net']} แต้ม) นั่งจิบกาแฟรอสวยๆ ส่วน {last['team_name']} ({last['net']} แต้ม) เตรียมเช็กยอดเงินในบัญชีไว้ได้เลย!",
        f"☕ {leader['team_name']} นำโด่งที่ {leader['net']} แต้ม ดูทรงได้กินฟรีสูงมาก ฝั่งบ๊วยอย่าง {last['team_name']} ({last['net']} แต้ม) ยังพอมีอีก {remaining} คู่ให้ปาฏิหาริย์เกิด!",
        f"💸 โซนล่างเบียดกันเดือด! ตอนนี้ {last['team_name']} ({last['net']} แต้ม) รับบทเจ้ามือชั่วคราว รอดูอีก {remaining} คู่ที่เหลือว่าจะรอดหรือจะร่วง!",
    ]

    top3 = ranked[:3]
    bottom3 = ranked[-3:]

    lines = [
        random.choice(openers),
        "",
        "🟢 โซนลุ้นกาแฟฟรี (Top 3 ตอนนี้):",
    ]
    for idx, p in enumerate(top3, start=1):
        hit_note = f" (ลบ {p['hit']})" if p["hit"] > 0 else ""
        lines.append(f"{idx}. {p['team_name']} ({p['player_name']}): {p['net']} แต้ม{hit_note}")

    lines.extend(["", "🔴 โซนเสี่ยงเจ้ามือ (Bottom 3 ตอนนี้):"])
    start_rank = len(ranked) - len(bottom3) + 1
    for idx, p in enumerate(bottom3, start=start_rank):
        hit_note = f" (ลบ {p['hit']})" if p["hit"] > 0 else ""
        lines.append(f"{idx}. {p['team_name']} ({p['player_name']}): {p['net']} แต้ม{hit_note}")

    lines.extend(
        [
            "",
            f"💬 {random.choice(banter_lines)}",
            f"⏳ เหลืออีก {remaining} คู่ก่อนสรุปยอดจริง",
            f"📊 ดูตารางเต็ม: {DASHBOARD_URL}",
        ]
    )
    return "\n".join(lines)


def build_final_gw_message(league_name, gw, ranked):
    top3 = ranked[:3]
    middle = ranked[3:-3] if len(ranked) > 6 else []
    bottom3 = ranked[-3:]

    lines = [f"☕ {league_name} — สรุปผลทางการ GW{gw}", "", "🏆 TOP 3 (ได้กินกาแฟฟรี ☕):"]
    for idx, p in enumerate(top3, start=1):
        lines.append(f"{idx}. {p['team_name']} ({p['player_name']}): {p['net']} pts")

    if middle:
        lines.extend(["", "😐 MIDDLE (เสมอตัว):"])
        for idx, p in enumerate(middle, start=4):
            lines.append(f"{idx}. {p['team_name']}: {p['net']} pts")

    lines.extend(["", "💸 BOTTOM 3 (เจ้ามือจ่ายค่ากาแฟ 💸):"])
    start_rank = len(ranked) - len(bottom3) + 1
    for idx, p in enumerate(bottom3, start=start_rank):
        lines.append(f"{idx}. {p['team_name']} ({p['player_name']}): {p['net']} pts")

    lines.extend(["", f"📊 ตารางและสถิติสะสมทั้งฤดูกาล:\n{DASHBOARD_URL}"])
    return "\n".join(lines)


def main():
    existing = load_existing_data()
    last_notified_gw = existing.get("last_notified_gw", 0)
    last_live_gw = existing.get("last_live_gw", 0)
    last_live_finished_count = existing.get("last_live_finished_count", 0)

    bootstrap = fetch_json("https://fantasy.premierleague.com/api/bootstrap-static/")
    events = bootstrap.get("events", [])

    current_event = next((e for e in events if e.get("is_current")), None)
    finished_events = [e for e in events if e.get("finished") and e.get("data_checked")]
    latest_finished_gw = max((e["id"] for e in finished_events), default=0)

    standings_data = fetch_json(
        f"https://fantasy.premierleague.com/api/leagues-classic/{FPL_LEAGUE_ID}/standings/"
    )
    league_name = standings_data["league"]["name"]
    entries = standings_data["standings"]["results"]

    max_gw = current_event["id"] if current_event else latest_finished_gw
    print(
        f"DEBUG: current_event={current_event['id'] if current_event else None}, "
        f"latest_finished_gw={latest_finished_gw}, last_notified_gw={last_notified_gw}, "
        f"last_live_gw={last_live_gw}, last_live_finished_count={last_live_finished_count}"
    )

    managers = []
    for entry in entries:
        entry_id = entry["entry"]
        hist_data = fetch_json(
            f"https://fantasy.premierleague.com/api/entry/{entry_id}/history/"
        )
        history_map = {}
        for h in hist_data.get("current", []):
            gw_num = str(h["event"])
            raw = h["points"]
            hit = h["event_transfers_cost"]
            history_map[gw_num] = {
                "raw": raw,
                "hit": hit,
                "net": raw - hit,
                "total": h["total_points"],
            }

        managers.append(
            {
                "id": entry_id,
                "team_name": entry["entry_name"],
                "player_name": entry["player_name"],
                "history": history_map,
            }
        )

    # 1. Check if a Gameweek has officially finished and hasn't been notified yet
    if latest_finished_gw > last_notified_gw:
        final_ranked = []
        for m in managers:
            rec = m["history"].get(str(latest_finished_gw), {"raw": 0, "hit": 0, "net": 0})
            final_ranked.append(
                {
                    "team_name": m["team_name"],
                    "player_name": m["player_name"],
                    "raw": rec["raw"],
                    "hit": rec["hit"],
                    "net": rec["net"],
                }
            )
        final_ranked.sort(key=lambda x: (x["net"], x["raw"]), reverse=True)
        msg = build_final_gw_message(league_name, latest_finished_gw, final_ranked)
        send_line_message(msg)
        last_notified_gw = latest_finished_gw
        last_live_gw = latest_finished_gw
        last_live_finished_count = 0

    # 2. Otherwise, check if the current active GW has newly finished matches (mid-GW banter)
    elif current_event and not (current_event.get("finished") and current_event.get("data_checked")):
        active_gw = current_event["id"]
        fixtures = fetch_json(
            f"https://fantasy.premierleague.com/api/fixtures/?event={active_gw}"
        )
        total_fixtures = len(fixtures)
        finished_count = sum(
            1 for fx in fixtures if fx.get("finished_provisional") or fx.get("finished")
        )

        prev_count = last_live_finished_count if last_live_gw == active_gw else 0
        print(
            f"DEBUG MID-GW: active_gw={active_gw}, "
            f"finished_count={finished_count}/{total_fixtures}, prev_count={prev_count}"
        )

        if finished_count > 0 and finished_count > prev_count:
            live_ranked = compute_live_gw_scores(active_gw, managers)
            msg = build_mid_gw_thai_message(
                active_gw, finished_count, total_fixtures, live_ranked
            )
            send_line_message(msg)
            last_live_gw = active_gw
            last_live_finished_count = finished_count
    else:
        print("DEBUG: No new finished GW and no active mid-GW fixtures to notify.")

    output = {
        "league_name": league_name,
        "max_gw": max_gw,
        "last_notified_gw": last_notified_gw,
        "last_live_gw": last_live_gw,
        "last_live_finished_count": last_live_finished_count,
        "managers": managers,
    }

    with open(DATA_FILE, "w", encoding="utf-8") as f:
        json.dump(output, f, ensure_ascii=False, indent=2)


if __name__ == "__main__":
    main()
