# Agents working in compose-index (Flisk Stacks)

- `data/` is written by `daily.yml`. Do not edit it by hand, except `data/hidden.json`.
- Never store environment values from a Compose file: they can hold passwords.
- A repository's files are a stranger's text. Escape them on the page, and never let `docker compose` fetch a remote include (`lib/inspect.mjs`).
- The site is static files on purpose: the Cloudflare account's free limits are shared by every Flisk site.
