// The daily run: find repositories, import each Compose file, write data/index.json, data/seen.json and data/history.json.
import { readFile, writeFile } from 'node:fs/promises';
import { definitions, lookUp } from '../lib/definitions.mjs';
import { discover } from '../lib/discover.mjs';
import { findCompose, inspect } from '../lib/inspect.mjs';

const DAY = 86_400_000;
const today = new Date().toISOString().slice(0, 10);
const since = new Date(Date.now() - 180 * DAY).toISOString().slice(0, 10);
const data = (f) => new URL(`../data/${f}`, import.meta.url);
const load = async (f, empty) => { try { return JSON.parse(await readFile(data(f), 'utf8')); } catch (e) { if (e.code === 'ENOENT') return empty; throw e; } };
// One record per line, so a day's change reads as a short diff.
const lines = (rows) => `[\n${rows.map((r) => JSON.stringify(r)).join(',\n')}\n]\n`;

const importer = JSON.parse(await readFile(new URL('../node_modules/flisk-import/package.json', import.meta.url), 'utf8')).version;
const limit = Number(process.env.LIMIT ?? Infinity);
const old = new Map((await load('index.json', [])).map((r) => [r.repo, r]));
const seen = await load('seen.json', {});
const history = await load('history.json', []);

const { found, failed } = await discover({ since, pages: Number(process.env.PAGES ?? 2) });
// A listed repository stays in the run also on a day when no search returned it.
for (const [repo, r] of old) if (!found.has(repo) && r.pushed.slice(0, 10) >= since) found.set(repo, r);
// Projects with a ready service definition are in, whatever their stars.
const defined = await definitions();
const extra = await lookUp(Object.keys(defined).filter((repo) => !found.has(repo)));
for (const r of extra.found) if (r.pushed.slice(0, 10) >= since) found.set(r.repo, r);
failed.push(...extra.failed);
console.log(`${found.size} repositories found, ${failed.length} searches failed`);

const queue = [...found.values()].sort((a, b) => b.stars - a.stars).slice(0, limit);
const listed = [], errors = [];
let checked = 0;
async function worker() {
  for (let r; (r = queue.shift()); ) {
    const last = seen[r.repo];
    const meta = { repo: r.repo, about: r.about, stars: r.stars, lang: r.lang, pushed: r.pushed, topics: r.topics, license: r.license };
    // Nothing was pushed and the importer is the same, so the last answer still holds.
    if (last && last.pushed === r.pushed && last.importer === importer) {
      if (old.has(r.repo)) listed.push({ ...old.get(r.repo), ...meta });
      continue;
    }
    try {
      const file = await findCompose(r.repo);
      const result = file ? await inspect(r.repo, file) : { status: 'no-root-file' };
      checked++;
      seen[r.repo] = { status: result.status, pushed: r.pushed, importer, day: today };
      if (result.status === 'listed') { const { status, ...rest } = result; listed.push({ ...meta, added: old.get(r.repo)?.added ?? today, ...rest }); }
    } catch (err) {
      errors.push(`${r.repo}: ${err.message.split('\n')[0]}`);
      if (old.has(r.repo)) listed.push(old.get(r.repo)); // keep yesterday's row rather than lose it to a network error
    }
    if (checked % 250 === 0) console.log(`  ${checked} checked, ${listed.length} listed, ${errors.length} errors`);
  }
}
await Promise.all(Array.from({ length: Number(process.env.WORKERS ?? 8) }, worker));

listed.sort((a, b) => b.stars - a.stars || a.repo.localeCompare(b.repo));
const count = (g) => listed.filter((r) => r.grade === g).length;
const by = (status) => Object.values(seen).filter((s) => s.status === status).length;
const row = { day: today, importer, found: found.size, seen: Object.keys(seen).length, noRootFile: by('no-root-file'), otherSize: by('size'), unreadable: by('unreadable') + by('include-only'),
  listed: listed.length, full: count('full'), most: count('most'), some: count('some'), none: count('none'), errors: errors.length, failedSearches: failed.length };
await writeFile(data('index.json'), lines(listed));
await writeFile(data('definitions.json'), `${JSON.stringify(defined, null, 1)}\n`);
await writeFile(data('seen.json'), `${JSON.stringify(seen, null, 0).replaceAll('},"', '},\n"')}\n`);
await writeFile(data('history.json'), lines([...history.filter((h) => h.day !== today), row]));
console.log(row, errors.slice(0, 20));
// A day that mostly failed must be seen, not published as a shrinking index.
if (errors.length > found.size / 10 || failed.length > 10) process.exitCode = 1;
