"""Builders returning dicts in FPL's API shape. All data is synthetic."""


def element(id, team, element_type):
    return {"id": id, "team": team, "element_type": element_type}


def fixture(id, event, team_h, team_a, *, started, finished_provisional, finished,
            bps=None):
    """bps: optional {"h": [{"element": id, "value": n}], "a": [...]}."""
    stats = []
    if bps is not None:
        stats.append({"identifier": "bps", "h": bps.get("h", []), "a": bps.get("a", [])})
    return {
        "id": id,
        "event": event,
        "team_h": team_h,
        "team_a": team_a,
        "started": started,
        "finished_provisional": finished_provisional,
        "finished": finished,
        "stats": stats,
    }


def live_element(id, minutes, total_points, bonus=0, goals=0):
    return {"id": id, "stats": {"minutes": minutes, "total_points": total_points,
                                "bonus": bonus, "goals_scored": goals}}


def pick(element, position, multiplier=1, is_captain=False, is_vice_captain=False):
    return {"element": element, "position": position, "multiplier": multiplier,
            "is_captain": is_captain, "is_vice_captain": is_vice_captain}


def picks_response(picks, active_chip=None, transfers_cost=0):
    return {
        "active_chip": active_chip,
        "entry_history": {"event_transfers_cost": transfers_cost},
        "picks": picks,
    }
