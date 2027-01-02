# Agents working in compose-index (Flisk Stacks)

- `data/` is written by `daily.yml`. Do not edit it by hand, except `data/hidden.json`.
- Never store environment values from a Compose file: they can hold passwords.
- A repository's files are a stranger's text. Escape them on the page, and never let `docker compose` fetch a remote include (`lib/inspect.mjs`).
- The site is static files on purpose: the Cloudflare account's free limits are shared by every Flisk site.
- Before you add or change what a person can do: [a program can do it too](https://github.com/flisk-sh/.github/blob/main/docs/PRODUCT.md#a-program-can-use-it-too), through one main way in (a script tag or SDK, an HTTP API, or MCP), or with a written reason why not.
