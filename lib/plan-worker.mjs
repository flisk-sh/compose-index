// Runs flisk-import's planner in its own process and prints JSON. Nothing is written and nothing is started.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parse } from 'yaml';

const dist = dirname(createRequire(import.meta.url).resolve('flisk-import/dist/cli.js'));
const load = (f) => import(pathToFileURL(join(dist, f)).href);
const [dir, file] = process.argv.slice(2);

function composeServices() {
  if (process.env.FLISK_IMPORT_DOCKER !== '0') {
    try {
      const args = ['compose', '--profile', '*', '-f', join(dir, file), 'config', '--no-interpolate', '--no-env-resolution', '--no-path-resolution', '--format', 'json'];
      return JSON.parse(execFileSync('docker', args, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 60_000 })).services;
    } catch { /* read as YAML below, as the importer does */ }
  }
  return parse(readFileSync(join(dir, file), 'utf8'), { merge: true }).services;
}

const out = { imported: [], reasons: [], missing: [] };
try {
  out.services = composeServices();
  const { buildPlan } = await load('plan.js');
  const plan = buildPlan(dir, { file });
  // planWrites applies the writer's own refusals, so a plan that cannot be written does not count as an import.
  const { planWrites } = await load('write.js');
  const writes = planWrites(plan, false);
  out.imported = plan.services.map((s) => s.originalName ?? s.name);
  out.reasons = plan.skips.filter((s) => s.detector === 'compose').map((s) => s.reason);
  out.written = writes.items.length;
  out.missing = Object.keys(out.services).filter((n) => !out.imported.includes(n));
} catch (err) {
  out.error = String(err?.message ?? err).split('\n')[0].replaceAll(dir, '.');
}
console.log(JSON.stringify(out));
