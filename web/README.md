# FPL Coffee League dashboard (web/)

React + Vite + TypeScript. Served from `https://pksng.github.io/fpl-dashboard/` (base path `/fpl-dashboard/`).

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

The page fetches `data.json` (and optionally `data/supporters.json`) next to `index.html`.
`data.json` is produced by the bot at the repo root and contains real names, so the local copy
`public/data.json` is git-ignored. To refresh it for local work: `cp ../data.json public/data.json`.
