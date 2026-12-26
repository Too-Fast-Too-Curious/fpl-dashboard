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
| `actions` | The 2 points for enough tackles, clearances and recoveries: how often the player got there this season |
| `mins`, `last` | Minutes played recently and in the last gameweek |
| `owned` | How many FPL managers own the player |
| `trend`, `sold` | Whether managers are buying or selling the player this gameweek |

Managers sell injured players, so the transfer inputs also carry team news.

FPL has paid 2 points for defensive contributions since 2025-26 (10 for a defender, 12 for a
midfielder or forward). The older seasons do not have them, so the other weights are fitted on points
without them, and `actions` is added with weight 1: it is already in points. Players with few matches
are pulled towards the average of their position.

The score is multiplied by FPL's chance of playing. Players who are injured, suspended or at 50% or
less are left out, and so are players whose club has no match.

The dashboard shows how many points each group of inputs adds to a player (`bot.why` in
`data/bot/{gw}.json`): `playing` (`avg`, `mins`, `last`), `attack`, `defence` (`cs`, `conceded`),
`actions`, `owned`, `transfers` (`trend`, `sold`), and `base`, the same starting value for the whole
position. The parts already include the chance of playing and add up to the expected points.

## Backtest

Average points a week, with automatic substitutions and the vice-captain rule. The first version
scored players by form (80%) and season average (20%), adjusted for fixture difficulty.

| Season | Weeks | First version | Without `actions` | Current |
| --- | --- | --- | --- | --- |
| 2022-23 | 36 | 63.3 | 67.8 | 68.8 |
| 2023-24 | 37 | 57.8 | 65.0 | 65.3 |
| 2024-25 | 37 | 61.6 | 66.4 | 66.9 |
| 2025-26 | 37 | 55.5 | 61.9 | 62.7 |
| 2026-27 GW2-16 (not used to choose inputs) | 15 | not run | 59.8 | 59.8 |

The last two columns are averages over small random changes to the scores (standard deviation 0.2),
because one squad a week is a noisy measure; the first is one squad a week from an earlier test, so
compare it only roughly. In each row the weights were fitted on other seasons only; the weights in the
code are fitted on the four full seasons.

Adding `actions` gives 0.7 points a week over the four full seasons (standard error 0.3). On 2026-27
the points show no gain (0.1, standard error 1.2; without the random changes 58.3 against 59.8,
standard error of the difference 2.0). The predictions are better there too: for players expected to
score 3 or more, the squared error falls by 0.13 (standard error 0.06), and defenders are
under-estimated by 0.2 points instead of 0.5. FPL's average manager scored 53.9 a week in 2026-27
GW2-16.

Tried and not used, because they did not help reliably: last season's statistics, player price, recent
form, starts, bonus points, saves, other shapes of the ownership and transfer inputs, a different bench
weight, and fitting with more weight on the best players. Tree-based machine-learning models scored 1
to 2 points a week less, and about the same when averaged with the current version.

Limits:

- Past injury news is not in the data, so the backtest picks some players who were injured.
- Transfers in the backtest are final counts; the bot will see them a few hours before the deadline.
- FPL's `ep_next` is not used, because its saved past values may include information from after the
  matches.
- One week varies far more than the gain, so the bot will still lose often.
- GW1 gives no team: there are no minutes to work from.

Google OR-Tools, an exact solver, found the same squad or one at most 0.4 expected points better on
GW2-16 of 2026-27 (checked before the transfer inputs and `actions` were added). Better predictions
matter more than a better search.

Data: [vaastav/Fantasy-Premier-League](https://github.com/vaastav/Fantasy-Premier-League) (MIT)
and the FPL API for 2026-27 GW2-16. It is not copied into this repository.
