// The projects that have a ready service.json definition in flisk-sh/flisk-service-definitions.
import { execFile } from 'node:child_process';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { toProject } from './discover.mjs';
const run = promisify(execFile);
export const REGISTRY = 'https://github.com/flisk-sh/flisk-service-definitions';

/** { "owner/name": "apps/ow/owner/name" } for every app made from a whole repository. Samples from a folder of one are left out. */
export async function readDefinitions(root) {
  const out = {};
  for (const file of (await readdir(join(root, 'apps'), { recursive: true })).filter((f) => f.endsWith('app.json')).sort()) {
    const app = JSON.parse(await readFile(join(root, 'apps', file), 'utf8'));
    const repo = app.repository?.match(/^https:\/\/github\.com\/([^/]+\/[^/]+)$/)?.[1];
    if (repo) out[repo] = `apps/${file.replace(/\/app\.json$/, '')}`;
  }
  return out;
}

export async function definitions() {
  const dir = await mkdtemp(join(tmpdir(), 'definitions-'));
  try {
    await run('git', ['clone', '--quiet', '--depth', '1', REGISTRY, dir]);
    return await readDefinitions(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** What GitHub says about these repositories, five a search. One that is gone, private, archived or a fork is not in the answer. */
export async function lookUp(repos, { pause = 2100 } = {}) {
  const found = [], failed = [];
  for (let i = 0; i < repos.length; i += 5) {
    const q = `${repos.slice(i, i + 5).map((r) => `repo:${r}`).join(' ')} archived:false is:public`;
    try {
      const { stdout } = await run('gh', ['api', '-X', 'GET', 'search/repositories', '-f', `q=${q}`], { maxBuffer: 16e6 });
      found.push(...JSON.parse(stdout).items.map(toProject));
    } catch (err) {
      // GitHub answers 422 when none of the five exists any more.
      if (!/HTTP 422/.test(err.stderr ?? '')) failed.push(q);
    }
    await new Promise((r) => setTimeout(r, pause)); // GitHub allows 30 searches a minute
  }
  return { found, failed };
}
