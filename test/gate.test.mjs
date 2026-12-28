import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allowed, COPY, shownProjects } from '../lib/gate.mjs';

const rows = [{ repo: 'Acme/shop' }, { repo: 'acme-two/shop' }, { repo: 'other/app' }];
const rules = { ...COPY, blocked: { domains: [], archive: [], github: ['acme', 'other/app'] } };

test('a blocked account takes its projects with it, and a similar name stays', () => {
  assert.deepEqual(allowed(rows, rules), [{ repo: 'acme-two/shop' }]);
});

test('the list is read from Connectors, and when it cannot be read the copy is used', async () => {
  const seen = [];
  assert.deepEqual(await shownProjects(rows, async (url) => { seen.push(url); return Response.json(rules); }), [{ repo: 'acme-two/shop' }]);
  assert.deepEqual(seen, ['https://connectors.flisk.si/ethics/rules.json']);
  assert.equal(allowed(rows).length, 3);
});
