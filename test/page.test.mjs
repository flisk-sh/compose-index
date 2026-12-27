import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { readDefinitions } from '../lib/definitions.mjs';

const root = new URL('../', import.meta.url);

test('the page is built with every value filled in, and hidden projects stay out', () => {
  execFileSync(process.execPath, ['scripts/page.mjs'], { cwd: root });
  const html = readFileSync(new URL('dist/stacks/index.html', root), 'utf8');
  const rows = JSON.parse(readFileSync(new URL('dist/stacks/projects.json', root), 'utf8'));
  const hidden = JSON.parse(readFileSync(new URL('data/hidden.json', root), 'utf8'));
  assert.ok(!/\{\{|NaN|undefined/.test(html));
  assert.ok(rows.length >= 100);
  assert.ok(rows.every((r) => !hidden.includes(r.repo) && r.services.length >= 3 && r.services.length <= 20));
  assert.ok(rows.every((r) => r.services.every((s) => !/undefined|null/.test(s.image ?? ''))));
});

test('every local file the page names is in /stacks', () => {
  const html = readFileSync(new URL('dist/stacks/index.html', root), 'utf8');
  const paths = [...html.matchAll(/(?:src|href)="(\/[^"/][^"]*)"/g)].map((m) => m[1]);
  assert.ok(paths.length >= 4);
  for (const p of paths) { assert.ok(p.startsWith('/stacks/'), p); readFileSync(new URL(`dist${p}`, root)); }
});

test('a definition counts for a whole repository, not for a folder of one or a hand-written app', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'definitions-test-'));
  for (const [path, repository] of [['ac/acme/shop', 'https://github.com/Acme/Shop'], ['do/docker/flask', 'https://github.com/docker/awesome-compose/tree/master/flask'], ['fl/flisk/kanban', undefined]]) {
    mkdirSync(join(dir, 'apps', path), { recursive: true });
    writeFileSync(join(dir, 'apps', path, 'app.json'), JSON.stringify({ repository }));
  }
  assert.deepEqual(await readDefinitions(dir), { 'Acme/Shop': 'apps/ac/acme/shop' });
});

test('projects with a ready definition say where it is', () => {
  const rows = JSON.parse(readFileSync(new URL('dist/stacks/projects.json', root), 'utf8'));
  const ready = rows.filter((r) => r.definition);
  assert.ok(ready.length >= 20);
  assert.ok(ready.every((r) => /^apps\/[^/]+\/[^/]+\/[^/]+$/.test(r.definition)));
});
