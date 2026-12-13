# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog 1.1.0](https://keepachangelog.com/en/1.1.0/), and this
project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Changed

- A crashed schedule gate now shows a warning on the run instead of passing silently.

## [1.0.1] - 2026-12-13

### Changed

- Players whose match has not kicked off show "-" and "ยังไม่เตะ" instead of 0 points, in the
  fixtures tab and the squad sheet.

### Fixed

- A run that starts just before 23:00 no longer sends a LINE message after quiet hours begin.
- The schedule gate fails open even when it crashes before it starts; overlapping Pages deploys
  queue instead of failing; only `main` can deploy.
- Crash paths for a manager with no history and for a cut-off LINE response.
- A failed reload keeps the dashboard data on screen with a short notice.
- URL state: stepping back from a future gameweek drops `tab=fixtures`, a desktop link to a future
  gameweek works, and closing a squad sheet drops the list or lineup choice.
- The gameweek arrows keep keyboard focus at the first and last gameweek.
- Fixtures with no owners are no longer toggles; postponed fixtures use the right colour.
- Owner initials skip a leading Thai vowel; Thai page title by default.

## [1.0.0] - 2026-12-13

### Added

- React + Vite + TypeScript dashboard in `web/`, with a squad sheet (transfers, hit, chip,
  autosubs) and a fixtures tab.
- Live scoring with auto-subs, vice-captain and provisional bonus.
- Thai banter engine with a locale catalog (`locales/line/th.json`) and LINE pushes capped by a
  monthly quota guard.
- LINE card messages: each update is a text plus a compact dashboard-style card; set the
  repository variable `BOT_LINE_FORMAT=text` to roll back.
- GW tie-break by captain points, vice-captain points, then goals, shared with the web app.
- Published data split under `data/` (`league.json`, `meta.json`, `supporters.json`,
  `season/`, `gw/{n}.json`).
- FPL-calendar schedule gate (`python -m fpl.gate`): match windows, a morning-after run, a daily
  refresh and an afternoon final.
- One workflow, `update-and-deploy.yml`, that updates data, builds the web app and deploys Pages.
- Manual send from the workflow: Run workflow with `send` set to `auto`, `live` or `final`.
- Fixtures date picker (today by default) and future gameweeks from the season calendar.
- Thai and English dashboard (`?lang=en`), with Thai as the default.
- Faux-3D player cartoon with a cheer animation.
- Version in the dashboard footer, linked to its GitHub release.
- README, CONTRIBUTING, AGENTS, VERSION and CHANGELOG, with architecture and schedule diagrams.

### Changed

- The bot runs as `python -m fpl` (logic in `fpl/run.py`).
- Pages now serves the built app from `web/dist` with `data/` copied alongside.

### Removed

- Root `index.html` (legacy page).
- `fetch_fpl.py` (replaced by `python -m fpl`).
- Root `data.json` (replaced by `data/league.json`).
- `update.yml` and `pages.yml` workflows.

[Unreleased]: https://github.com/pksng/fpl-dashboard/compare/v1.0.1...HEAD
[1.0.1]: https://github.com/pksng/fpl-dashboard/compare/v1.0.0...v1.0.1
[1.0.0]: https://github.com/pksng/fpl-dashboard/releases/tag/v1.0.0
