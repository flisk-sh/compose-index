import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const root = new URL('../', import.meta.url);

test('the page is built with every value filled in, and hidden projects stay out', () => {
  execFileSync(process.execPath, ['scripts/page.mjs'], { cwd: root });
  const html = readFileSync(new URL('dist/compose/index.html', root), 'utf8');
  const rows = JSON.parse(readFileSync(new URL('dist/compose/projects.json', root), 'utf8'));
  const hidden = JSON.parse(readFileSync(new URL('data/hidden.json', root), 'utf8'));
  assert.ok(!/\{\{|NaN|undefined/.test(html));
  assert.ok(rows.length >= 100);
  assert.ok(rows.every((r) => !hidden.includes(r.repo) && r.services.length >= 3 && r.services.length <= 20));
});

test('every local file the page names is in /compose', () => {
  const html = readFileSync(new URL('dist/compose/index.html', root), 'utf8');
  const paths = [...html.matchAll(/(?:src|href)="(\/[^"/][^"]*)"/g)].map((m) => m[1]);
  assert.ok(paths.length >= 4);
  for (const p of paths) { assert.ok(p.startsWith('/compose/'), p); readFileSync(new URL(`dist${p}`, root)); }
});
