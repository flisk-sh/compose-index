# Flisk Stacks

Public GitHub projects that run 3 to 20 services with Docker Compose: what they run, and what `flisk import` keeps or leaves out.

Live at [flisk.sh/stacks](https://flisk.sh/stacks/), updated every day.

- `npm run collect` finds projects, runs the real `flisk-import` planner on each and updates `data/`. It needs the `gh` CLI signed in, and Docker Compose (no running Docker). A project is read again only after a push or a new importer version.
- `npm run page` writes the site into `dist/`, from `site/` and `data/`.
- `npm test`

| File | What it holds |
|---|---|
| `data/index.json` | One project a line: services, images, result, what was left out. Never environment values. |
| `data/hidden.json` | Projects whose owner asked not to be listed |
| `data/definitions.json` | Projects with a ready definition in [flisk-service-definitions](https://github.com/flisk-sh/flisk-service-definitions), and where it is |
| `data/history.json` | One line of totals a day |
| `data/seen.json` | Every project checked and the answer, so a run repeats no work |

`LIMIT=200 npm run collect` checks only the 200 projects with the most stars. `PAGES` sets how many result pages each search reads.

## How it runs

`daily.yml` collects, commits `data/` and starts `deploy.yml`, which puts static files on Cloudflare. No Worker code, database or timer runs there.

"Every service" means that `flisk-import` planned each one. No project is started, so it does not prove that a project runs.

Is your project listed and you would rather it was not? Open an issue.
