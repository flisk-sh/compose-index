// The ethics gate for the list (flisk-sh/connectors ADR 0174): a project whose GitHub account was blocked on any Flisk site is not shown here.
// The list is connectors.flisk.si/ethics/rules.json, and `ethics-rules.json` is a copy for when it cannot be read.
// The check, `ethics.mjs`, comes from flisk-sh/gel: never edit it here.
import { readFileSync } from 'node:fs';
import { judge, loadRules } from './ethics.mjs';

export const COPY = JSON.parse(readFileSync(new URL('ethics-rules.json', import.meta.url), 'utf8'));
export const allowed = (rows, rules = COPY) => rows.filter((r) => judge(`github:${r.repo}`, rules) !== 'blocked');
/** It says nothing about what it left out, because the logs are public. */
export const shownProjects = async (rows, get = fetch) => allowed(rows, await loadRules(get, COPY));
