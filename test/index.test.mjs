import assert from 'node:assert/strict';
import { test } from 'node:test';
import { classify, grade, splitImage, toolOf } from '../lib/classify.mjs';
import { facts, inspect, localPath, references } from '../lib/inspect.mjs';

test('an image is split into name and tag', () => {
  assert.deepEqual(splitImage('ghcr.io/a/b:${TAG:-1.2}@sha256:abc'), { name: 'a/b', tag: '1.2' });
  assert.deepEqual(splitImage('localhost:5000/x'), { name: 'x', tag: null });
  assert.deepEqual(splitImage('docker.io/library/postgres:16'), { name: 'postgres', tag: '16' });
  assert.deepEqual(splitImage('redis:$VERSION'), { name: 'redis', tag: '' });
});

test('tools are known by image, not by a word in another name', () => {
  assert.equal(toolOf('pgvector/pgvector:pg16'), 'PostgreSQL');
  assert.equal(toolOf('bitnami/redis:7'), 'Redis');
  assert.equal(toolOf('oliver006/redis_exporter'), null);
  assert.equal(toolOf('acme/postgres-backup'), null);
});

test('plan lines are notes or losses, and an unknown line is a loss', () => {
  assert.equal(classify('service "a" container_name "x" is dropped: Flisk names containers itself').type, 'note');
  assert.deepEqual(classify('service "a" keys not translated: tty, labels'), { type: 'loss', label: 'Setting not kept', keys: ['tty', 'labels'] });
  assert.equal(classify('service "a" volume "/x" is not translated (…); not mounted').label, 'Volume not mounted');
  assert.equal(classify('something new').type, 'loss');
});

test('grades', () => {
  assert.equal(grade({ services: 3, imported: 3, losses: 0 }), 'full');
  assert.equal(grade({ services: 3, imported: 3, losses: 1 }), 'most');
  assert.equal(grade({ services: 3, imported: 2, losses: 0 }), 'some');
  assert.equal(grade({ services: 3, imported: 0, losses: 0 }), 'none');
});

test('only files inside the repository are followed', () => {
  assert.equal(localPath('deploy', '../base.yml'), 'base.yml');
  for (const p of ['../x.yml', '/etc/passwd', '~/x', 'https://x/y.yml', '${D}/x.yml', 'git@github.com:a/b.git']) assert.equal(localPath('', p), null);
  assert.equal(references({ include: ['https://github.com/a/b.git'] }, '').remote, true);
});

test('no environment values are kept', () => {
  const out = JSON.stringify(facts({ db: { image: 'postgres:16', environment: { POSTGRES_PASSWORD: 'hunter2' } } }));
  assert.ok(!out.includes('hunter2'));
});

test('the real importer runs on a small stack', async () => {
  const text = 'services:\n  web:\n    build: .\n    ports: ["3000:3000"]\n    privileged: true\n  db:\n    image: postgres:16\n  cache:\n    image: redis:7\n';
  const r = await inspect('acme/shop', { file: 'compose.yaml', text });
  assert.equal(r.status, 'listed');
  assert.equal(r.imported, 3);
  assert.equal(r.grade, 'most');
  assert.deepEqual(r.losses, { 'Setting not kept: privileged': 1 });
  assert.equal((await inspect('acme/one', { file: 'compose.yaml', text: 'services:\n  a:\n    image: x\n' })).status, 'size');
});
