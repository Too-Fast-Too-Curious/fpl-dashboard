# Guidance for AI coding agents

## Repo map

- `fpl/`: bot (`python -m fpl`; entry logic in `fpl/run.py`; schedule gate `fpl/gate.py`).
- `web/`: React + Vite + TypeScript dashboard.
- `worker/`: Cloudflare Worker for the LINE webhook (`/botpick`, `/botcoffeetable`, `/botrecap26`); not deployed by the
  workflow. Its `/botpick` card and `fpl/squadcard.py` must match (`tests/golden/squad-card.json`).
- `data/`: published data written by the bot. `locales/`: bot message catalogs. `tests/`: Python tests.
- `.github/workflows/update-and-deploy.yml`: the only workflow.

## Commands

```sh
python3 -m unittest discover -s tests     # bot tests
python3 -m fpl.gate                       # offline schedule gate
FPL_LEAGUE_ID=<id> DRY_RUN=1 python3 -m fpl
cd web && npm ci && npm test && npm run typecheck && npm run build
cd worker && npm test                     # LINE Worker
```

## Rules

- Python 3.10+ standard library only. Node 24 for `web/`.
- Read the existing code and conventions first; make small diffs; add tests with behaviour changes.
- Conventional Commits in English. Do not add AI attribution trailers (no `Co-Authored-By` lines).
- Do not push or deploy from a local machine; the workflow deploys.
- No secrets in output or files. Never print tokens. The league id comes only from the
  `FPL_LEAGUE_ID` environment variable and is never written to a file.
- Use synthetic names in tests and fixtures.
- Data: squads keyed by manager id; never `birth_date`, news or image URLs in `data/`; Premier
  League images are hotlinked only.
- Keep the data byte format: JSON written with `ensure_ascii=False`, `indent=2`, no trailing newline.
- Rank parity: `tests/rank_cases.py` is shared by the Python and web tests.
- Versioning: Semantic Versioning; `VERSION` is the source of truth (the web footer reads it at
  build). Change `VERSION`, `web/package.json` and `CHANGELOG.md` together, and tag or publish a
  release only when asked (steps in `CONTRIBUTING.md`). Claude Code cloud sessions cannot publish
  releases or push tags: give the user the pre-filled release link described there.
