# FPL Coffee League dashboard (web/)

React + Vite + TypeScript. Served from `https://too-fast-too-curious.github.io/fpl-dashboard/` (base path `/fpl-dashboard/`).

## Run

```sh
npm ci
npm run dev          # http://localhost:5173/fpl-dashboard/
npm test             # Vitest (pure logic in src/lib)
npm run typecheck    # tsc -b --noEmit
npm run build        # tsc -b && vite build -> dist/
npm run preview      # serve dist/ locally
```

## Data

The page fetches `data/league.json` (plus `data/gw/*.json`, `data/season/*.json` and
`data/supporters.json`) relative to `index.html`. All of it lives in the repo-root `data/` folder
(see `../data/README.md`) and contains real names, so the local copy `public/data/` is git-ignored.
`npm run dev` and `npm run preview` mirror `../data` into `public/data` first (stale files are
pruned); to refresh by hand: `node scripts/copy-data.mjs`.
