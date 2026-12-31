# Contributing

## Setup

- Python 3.10+ (standard library only; do not add dependencies to the bot).
- Node 24 for `web/`.

## Tests

```sh
python3 -m unittest discover -s tests
cd web && npm test
```

Both must pass before you open a pull request. Behaviour changes come with tests.

## Workflow

- Work on a branch; do not commit to `main` directly.
- Use Conventional Commits in English (`feat(bot): ...`, `fix(web): ...`, `ci: ...`); mark
  breaking changes with `!`.
- Keep pull requests small and reviewable. Say in the description how you tested.
- Use synthetic names in tests and fixtures; never real people or a real league.
- Never commit secrets, tokens, `.env` files or the league id.

## Versioning and releases

The project follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html): `MAJOR.MINOR.PATCH`.
`VERSION` is the single source of truth; the dashboard footer reads it at build time and links
to the GitHub release.

- PATCH: fixes and small tweaks that change no data format, variable or LINE behaviour.
- MINOR: new features that stay compatible with existing `data/` files and repository settings.
- MAJOR: breaking changes (commits marked `!`): a `data/` schema change, a new required variable
  or secret, or a removed feature.

To release `x.y.z`:

1. In `CHANGELOG.md`, move the `[Unreleased]` notes under `## [x.y.z] - YYYY-MM-DD`.
2. Set `VERSION` to `x.y.z`, and run `npm version x.y.z --no-git-tag-version` in `web/`.
3. Commit `chore(release): vx.y.z` and push it to `main`.
4. Tag and publish: `git tag -a vx.y.z -m vx.y.z && git push origin vx.y.z`, then
   `gh release create vx.y.z --title vx.y.z --notes-file <the changelog section>`.

Claude Code cloud sessions cannot do step 4: GitHub refuses the release and the tag push fails. After the
release commit is merged, the agent gives the user this link, with the version and the full merge commit
SHA filled in, and the changelog section as text to paste into the description:

```text
https://github.com/Too-Fast-Too-Curious/fpl-dashboard/releases/new?tag=vx.y.z&target=<merge commit SHA>&title=vx.y.z
```

The user opens it and clicks **Publish release**, which also creates the tag. The agent does not report
the release as published until it has checked that it exists.

Bot data commits (`chore(data): ...`) are not releases.

## Data rules

- Squads are keyed by manager id only.
- Never store `birth_date`, news or image URLs in `data/` files.
- Premier League images are hotlinked only, never stored.
- `data/` files are written by the bot; do not hand-edit them except `data/supporters.json`.

## Banter lines

Add or edit lines in `locales/line/th.json`. Keep the existing ids and pools, add new lines to
an existing pool, and keep the placeholders each string uses. Run the tests; `tests/test_i18n.py`
and `tests/test_banter.py` check the catalog.

## Rank parity

GW ranking must match between the bot and the dashboard. The shared cases live in
`tests/rank_cases.py`; the Python, web and Worker tests cover them. The Worker
(`worker/src/index.js`) ranks for `/botcoffeetable`. Change the rule in all three places
and update the cases together.
