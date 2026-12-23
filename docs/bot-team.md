# Bot team

`fpl/botteam.py` picks an FPL team for the bot: a new 100.0m squad every gameweek, with no transfers
and no chips. It uses fixed rules, so the same data always gives the same team. It needs no AI
service. Nothing calls it yet: the bot, the dashboard and LINE do not show it.

## Rules

15 players (2 GK, 5 DEF, 5 MID, 3 FWD), at most 100.0m, at most 3 from one club, a legal starting
XI, and a captain and vice-captain who both start. `broken_rules` checks the finished team, and
`pick` refuses to return one that breaks a rule.

## Expected points

Each player gets a score per match from what was known before the deadline:

| Input | Meaning |
| --- | --- |
| `avg` | Points per appearance this season |
| `attack` | Expected goals and assists, adjusted for the opponent and home advantage |
| `cs` | Chance of a clean sheet |
| `conceded` | Goals the opponent is expected to score |
| `mins`, `last` | Minutes played recently and in the last gameweek |

The score is multiplied by FPL's chance of playing. Players who are injured, suspended or at 50% or
less are left out, and so are players whose club has no match.

## Backtest

Average points a week, with automatic substitutions and the vice-captain rule. The first version
scored players by form (80%) and season average (20%), adjusted for fixture difficulty.

| Season | Weeks | First version | Current |
| --- | --- | --- | --- |
| 2022-23 | 36 | 63.3 | 64.1 |
| 2023-24 | 37 | 57.8 | 62.7 |
| 2024-25 | 37 | 61.6 | 66.2 |
| 2025-26 (not used to choose inputs) | 37 | 55.5 | 61.2 |
| 2026-27 GW2-10 (not used to choose inputs) | 9 | 56.0 | 60.2 |

On the two seasons kept aside, the gain is 5.5 points a week (standard error 2.2). For every row,
the weights were fitted on other seasons only. The weights in the code are fitted on all five.

Limits:

- Past injury news is not in the data, so the backtest picks some players who were injured.
- FPL's `ep_next` is not used, because its saved past values may include information from after the
  matches.
- One week varies far more than the gain, so the bot will still lose often.
- GW1 gives no team: there are no minutes to work from.

Against an exact solver on 12 past gameweeks, the squad search found the best squad in most weeks
and was never more than 0.15 expected points short.

Data: [vaastav/Fantasy-Premier-League](https://github.com/vaastav/Fantasy-Premier-League) (MIT). It
is not copied into this repository.
