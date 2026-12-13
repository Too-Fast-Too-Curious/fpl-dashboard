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
`tests/rank_cases.py`; the Python and web tests both read them. Change the rule in both places
and update the cases together.
