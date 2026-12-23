# Bot team

`fpl/botteam.py` picks an FPL team for the bot: a new 100.0m squad every gameweek, with no transfers
and no chips. It uses fixed rules, so the same data always gives the same team. It needs no AI
service. `fpl/botpicks.py` saves the team to `data/bot/{gw}.json` and the dashboard shows it in the
Bot tab. The team is refreshed at most every 6 hours, and on every run in the last 5 hours before the
deadline; then it is locked and gets its real points. LINE shows it with
the deadline reminder and when someone types `/botpick`.

GW2 to GW16 of 2026-27 are marked `simulated`: the algorithm was run afterwards, with only the data
known before each deadline, but without the injury news of that time.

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
| `owned` | How many FPL managers own the player |
| `trend`, `sold` | Whether managers are buying or selling the player this gameweek |

Managers sell injured players, so the transfer inputs also carry team news.

The score is multiplied by FPL's chance of playing. Players who are injured, suspended or at 50% or
less are left out, and so are players whose club has no match.

The dashboard shows how many points each group of inputs adds to a player (`bot.why` in
`data/bot/{gw}.json`): `playing` (`avg`, `mins`, `last`), `attack`, `defence` (`cs`, `conceded`),
`owned`, `transfers` (`trend`, `sold`), and `base`, the same starting value for the whole position.
The parts already include the chance of playing and add up to the expected points.

## Backtest

Average points a week, with automatic substitutions and the vice-captain rule. The first version
scored players by form (80%) and season average (20%), adjusted for fixture difficulty.

| Season | Weeks | First version | Without transfers | Current |
| --- | --- | --- | --- | --- |
| 2022-23 | 36 | 63.3 | 64.1 | 65.4 |
| 2023-24 | 37 | 57.8 | 62.7 | 63.5 |
| 2024-25 | 37 | 61.6 | 66.2 | 67.4 |
| 2025-26 | 37 | 55.5 | 61.2 | 62.5 |
| 2026-27 GW2-16 (not used to choose inputs) | 15 | not run | 60.3 | 59.8 |

Over the four full seasons the current version scores 5.2 points a week more than the first
(standard error 1.3). In each row the weights were fitted on other seasons only; the weights in the
code are fitted on the four full seasons. FPL's average manager scored 53.9 a week in 2026-27
GW2-16.

Tried and not used, because they did not help reliably: last season's statistics, player price and
recent form. A tree-based machine-learning model scored about the same as the current version.

Limits:

- Past injury news is not in the data, so the backtest picks some players who were injured.
- Transfers in the backtest are final counts; the bot will see them a few hours before the deadline.
- FPL's `ep_next` is not used, because its saved past values may include information from after the
  matches.
- One week varies far more than the gain, so the bot will still lose often.
- GW1 gives no team: there are no minutes to work from.

Google OR-Tools, an exact solver, found the same squad or one at most 0.4 expected points better on
GW2-16 of 2026-27 (checked before the transfer inputs were added). Better predictions matter more than a better search.

Data: [vaastav/Fantasy-Premier-League](https://github.com/vaastav/Fantasy-Premier-League) (MIT)
and the FPL API for 2026-27 GW2-16. It is not copied into this repository.
