# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog 1.1.0](https://keepachangelog.com/en/1.1.0/), and this
project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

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
- README, CONTRIBUTING, AGENTS, VERSION and CHANGELOG.

### Changed

- The bot runs as `python -m fpl` (logic in `fpl/run.py`).
- Pages now serves the built app from `web/dist` with `data/` copied alongside.

### Removed

- Root `index.html` (legacy page).
- `fetch_fpl.py` (replaced by `python -m fpl`).
- Root `data.json` (replaced by `data/league.json`).
- `update.yml` and `pages.yml` workflows.
