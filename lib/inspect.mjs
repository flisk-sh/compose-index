// Downloads one repository's root Compose file (and the local files it names) and runs the real flisk-import on it.
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, posix } from 'node:path';
import { promisify } from 'node:util';
import { parseDocument } from 'yaml';
import { classify, grade, splitImage, toolOf } from './classify.mjs';
const run = promisify(execFile);

export const COMPOSE_FILES = ['compose.yaml', 'compose.yml', 'docker-compose.yml', 'docker-compose.yaml'];
const MAX_BYTES = 1_000_000;
const PLAN = new URL('./plan-worker.mjs', import.meta.url).pathname;

export class RateLimited extends Error {}

/** A file's text at the repository's default branch, or null when there is none. Anything else throws, so a miss is a real miss. */
export async function rawFile(repo, path) {
  const url = `https://raw.githubusercontent.com/${repo}/HEAD/${path.split('/').map(encodeURIComponent).join('/')}`;
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(20_000), headers: { 'user-agent': 'compose-index' } });
      if (res.status === 404) return null;
      if (res.status === 429 || res.status === 403) throw new RateLimited(`raw.githubusercontent.com answered ${res.status}`);
      if (!res.ok) throw new Error(`${url} answered ${res.status}`);
      const text = await res.text();
      return text.length > MAX_BYTES ? null : text;
    } catch (err) {
      if (attempt >= 3) throw err;
      await new Promise((r) => setTimeout(r, err instanceof RateLimited ? 20_000 * (attempt + 1) : 1000));
    }
  }
}

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const list = (v) => (v === undefined || v === null ? [] : Array.isArray(v) ? v : [v]);
/** A repository path, or null when it is absolute, leaves the repository, is remote or comes from a variable. */
export function localPath(base, path) {
  if (typeof path !== 'string' || !path || /^[/~]|:\/\/|^git@|^oci:|\$|\\/.test(path)) return null;
  const full = posix.normalize(posix.join(base, path));
  return full.startsWith('..') || full === '.' ? null : full;
}

/** Files a Compose document names that change how it is read: include, extends, and file-backed secrets and configs. */
export function references(doc, base) {
  const compose = [], other = [];
  let remote = false;
  const add = (to, p) => { const l = localPath(base, p); if (l) to.push(l); else remote ||= typeof p === 'string' && /:\/\/|^git@|^oci:/.test(p); };
  for (const inc of list(doc.include)) for (const p of list(isObj(inc) ? inc.path : inc)) add(compose, p);
  for (const s of Object.values(isObj(doc.services) ? doc.services : {})) if (isObj(s) && isObj(s.extends) && s.extends.file) add(compose, s.extends.file);
  for (const group of [doc.secrets, doc.configs]) for (const d of Object.values(isObj(group) ? group : {})) if (isObj(d) && d.file) add(other, d.file);
  return { compose, other, remote };
}

function read(text) {
  const doc = parseDocument(text, { merge: true });
  if (doc.errors.length) return null;
  try { const v = doc.toJS(); return isObj(v) ? v : null; } catch { return null; }
}

/** null when the root holds no Compose file. */
export async function findCompose(repo) {
  for (const file of COMPOSE_FILES) {
    let text = await rawFile(repo, file);
    if (text === null) continue;
    // Git stores a symlink as its target path, and the raw host returns that path as the text.
    const link = /^[\w./-]+\.ya?ml$/.test(text.trim()) ? localPath('', text.trim()) : null;
    if (link) text = await rawFile(repo, link);
    return text === null ? null : { file, text };
  }
  return null;
}

/** Service names, images and a few plain facts, from the resolved Compose file. No values of environment variables are kept. */
export function facts(services) {
  return Object.entries(services).map(([name, s]) => {
    const image = typeof s.image === 'string' && !s.build ? splitImage(s.image) : null;
    return { name, ...(image?.name ? { image: image.name, tag: image.tag } : {}), ...(s.build ? { build: true } : {}),
      ...(typeof s.image === 'string' && toolOf(s.image) ? { tool: toolOf(s.image) } : {}), ...(s.healthcheck ? { health: true } : {}) };
  });
}

export async function inspect(repo, found, { min = 3, max = 20 } = {}) {
  // A file this parser cannot read still goes to the importer: if docker compose reads it and the importer does not, that is a result.
  const raw = read(found.text);
  if (raw && !raw.include) {
    if (!isObj(raw.services)) return { status: 'unreadable' };
    const count = Object.keys(raw.services).length;
    if (count < min || count > max) return { status: 'size', count };
  }

  const temp = await mkdtemp(join(tmpdir(), 'compose-index-'));
  // The folder carries the repository's name because Compose names the project after it.
  const dir = join(temp, repo.split('/')[1].replace(/^\.+/, '') || 'repo');
  try {
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, found.file), found.text);
    let remote = false;
    const seen = new Set([found.file]);
    const queue = raw ? [[raw, '']] : [];
    while (queue.length && seen.size < 60) {
      const [doc, base] = queue.shift();
      const refs = references(doc, base);
      remote ||= refs.remote;
      for (const [path, isCompose] of [...refs.compose.map((p) => [p, true]), ...refs.other.map((p) => [p, false])]) {
        if (seen.has(path)) continue;
        seen.add(path);
        const text = await rawFile(repo, path);
        if (text === null) continue;
        await mkdir(dirname(join(dir, path)), { recursive: true });
        await writeFile(join(dir, path), isCompose ? text : '');
        const child = isCompose && read(text);
        if (child) queue.push([child, posix.dirname(path) === '.' ? '' : posix.dirname(path)]);
      }
    }
    // A remote include would make docker compose fetch a stranger's address, so such a file is read as plain YAML.
    const env = { PATH: process.env.PATH, HOME: temp, ...(remote ? { FLISK_IMPORT_DOCKER: '0' } : {}) };
    const { stdout } = await run(process.execPath, [PLAN, dir, found.file], { cwd: temp, env, timeout: 90_000, maxBuffer: 32e6 });
    const plan = JSON.parse(stdout);
    if (!isObj(plan.services)) return { status: 'unreadable' };
    const services = facts(plan.services);
    if (services.length < min || services.length > max) return { status: 'size', count: services.length };
    const lines = plan.reasons.map(classify).filter((c) => c.type === 'loss');
    const losses = {};
    for (const { label, keys } of lines) for (const l of keys.length ? keys.map((k) => `${label}: ${k}`) : [label]) losses[l] = (losses[l] ?? 0) + 1;
    const n = Object.keys(losses).length;
    return { status: 'listed', file: found.file, services, imported: plan.imported.length,
      missing: plan.missing, grade: grade({ services: services.length, imported: plan.imported.length, losses: n }), losses, ...(plan.error ? { error: plan.error } : {}) };
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}
