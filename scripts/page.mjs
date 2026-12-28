// Builds dist/stacks/index.html and dist/stacks/projects.json from data/. No framework: the page is a template plus numbers worked out here.
import { cp, readFile, rm, writeFile } from 'node:fs/promises';
import { shownProjects } from '../lib/gate.mjs';

const root = new URL('../', import.meta.url);
const read = async (p) => JSON.parse(await readFile(new URL(p, root), 'utf8'));
const hidden = new Set(await read('data/hidden.json')); // projects whose owner asked not to be listed
const rows = await shownProjects((await read('data/index.json')).filter((r) => !hidden.has(r.repo)));
const history = await read('data/history.json');
const day = history.at(-1);
const defined = new Map(Object.entries(await read('data/definitions.json')).map(([repo, path]) => [repo.toLowerCase(), path]));
const definition = (repo) => defined.get(repo.toLowerCase());

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const n = (x) => x.toLocaleString('en-US');
const pct = (a, b) => Math.round((100 * a) / b);
/** How many repositories have each key; a repository counts once per key. */
const tally = (keysOf) => {
  const m = new Map();
  for (const r of rows) for (const k of new Set(keysOf(r))) m.set(k, (m.get(k) ?? 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])));
};

export const pgMajor = (tag) => Number(tag?.match(/(?:^|[-_])pg(\d+)/)?.[1] ?? tag?.match(/^v?(\d+)(?:\.|-|$)/)?.[1] ?? 0) || null;
const PG_SUPPORTED_FROM = 15; // PostgreSQL 14 had its last release in November 2026
const pgTags = (r) => r.services.filter((s) => s.tool === 'PostgreSQL' && !/timescale/.test(s.image ?? '')).map((s) => pgMajor(s.tag)).filter((v) => v >= 9 && v <= 19);

const tools = tally((r) => r.services.map((s) => s.tool).filter(Boolean));
const pg = tally(pgTags).sort((a, b) => b[0] - a[0]);
const losses = tally((r) => Object.keys(r.losses));
const all = day.full + day.most;
const pgRepos = rows.filter((r) => pgTags(r).length).length;
const pgOld = rows.filter((r) => pgTags(r).some((v) => v < PG_SUPPORTED_FROM)).length;

const bars = (list, total, cls = () => '') => `<ol class="bars">${list.map(([k, v]) =>
  `<li class="${cls(k)}"><span>${esc(k)}</span><i><b style="width:${(100 * v) / list.reduce((m, x) => Math.max(m, x[1]), 1)}%"></b></i><em>${n(v)}<small>${pct(v, total)}%</small></em></li>`).join('')}</ol>`;

const fill = {
  LISTED: n(day.listed), ALL: n(all), ALLPCT: pct(all, day.listed), FULL: n(day.full), SOME: n(day.some), NONE: n(day.none),
  SERVICES: n(rows.reduce((a, r) => a + r.services.length, 0)), SEEN: n(day.seen), NOFILE: n(day.noRootFile), SIZE: n(day.otherSize), UNREAD: n(day.unreadable),
  IMPORTER: esc(day.importer), DATE: new Date(`${day.day}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }),
  TOOLS: bars(tools.slice(0, 12), day.listed), PG: bars(pg.map(([k, v]) => [`PostgreSQL ${k}`, v]), pgRepos, (k) => (Number(k.split(' ')[1]) < PG_SUPPORTED_FROM ? 'old' : '')),
  DEFINED: n(rows.filter((r) => definition(r.repo)).length),
  PGOLD: n(pgOld), PGREPOS: n(pgRepos), PGOLDPCT: pct(pgOld, pgRepos), LOSSES: bars(losses.slice(0, 12), day.listed),
  TOOLOPTIONS: tools.slice(0, 30).map(([k, v]) => `<option value="${esc(k)}">${esc(k)} (${v})</option>`).join(''),
  LANGOPTIONS: tally((r) => (r.lang ? [r.lang] : [])).slice(0, 20).map(([k, v]) => `<option value="${esc(k)}">${esc(k)} (${v})</option>`).join(''),
};
const template = await readFile(new URL('site/stacks/index.html', root), 'utf8');
const html = template.replace(/\{\{(\w+)\}\}/g, (_, k) => { if (!(k in fill)) throw new Error(`no value for ${k}`); return fill[k]; });

// Only what the page shows.
const out = rows.map(({ repo, about, stars, lang, pushed, grade, file, services, imported, missing, losses: lost }) =>
  ({ repo, about: about.slice(0, 180), stars, lang, pushed: pushed.slice(0, 10), grade, file, imported, missing, lost, ...(definition(repo) ? { definition: definition(repo) } : {}),
    services: services.map((s) => ({ name: s.name, ...(s.tool ? { tool: s.tool } : {}), ...(s.build ? { build: 1 } : s.image ? { image: s.image + (s.tag ? `:${s.tag}` : '') } : {}) })) }));
await rm(new URL('dist/', root), { recursive: true, force: true });
await cp(new URL('site/', root), new URL('dist/', root), { recursive: true });
await writeFile(new URL('dist/stacks/index.html', root), html);
await writeFile(new URL('dist/stacks/projects.json', root), `[\n${out.map((r) => JSON.stringify(r)).join(',\n')}\n]\n`);
console.log(`dist/stacks/index.html and ${out.length} repositories`, { tools: tools.slice(0, 5), pgOld, pgRepos });
