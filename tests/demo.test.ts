import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { createApp } from '../src/app.js';
import { closingRule } from '../src/closing-policies.js';
import { Database } from '../src/database.js';
import { resetDemoData } from '../src/demo-routes.js';

const demo = createApp(undefined, { demo: true }).listen(0);
const plain = createApp().listen(0);
const url = (s: typeof demo) => `http://localhost:${(s.address() as AddressInfo).port}`;

before(() => resetDemoData());
after(() => {
  demo.close();
  plain.close();
  Database.getInstance().reset();
  closingRule.useDefault();
});

const json = { 'Content-Type': 'application/json' };

test('demo reset: restores the sample data and the default closing policy', async () => {
  const base = url(demo);
  const scored = await fetch(`${base}/projects/10/evaluations`, {
    method: 'POST', headers: { ...json, 'X-User-Id': '3' }, body: JSON.stringify({ studentId: 5, score: 40 }),
  });
  assert.equal(scored.status, 201);
  closingRule.use('low-average');

  const reset = await fetch(`${base}/demo/reset`, { method: 'POST' });
  assert.equal(reset.status, 200);
  assert.equal((await reset.json()).policy.name, 'failing-ratio');

  const project = await (await fetch(`${base}/projects/10`, { headers: { 'X-User-Id': '3' } })).json();
  assert.equal(project.status, 'open');
  assert.equal(project.evaluations.length, 0);
  assert.equal(Database.getInstance().evaluationLog.length, 0);
});

test('demo reset: not mounted unless the app is created in demo mode', async () => {
  const res = await fetch(`${url(plain)}/demo/reset`, { method: 'POST' });
  assert.equal(res.status, 404);
});

test('demo state header: the panel state survives a different instance', async () => {
  const base = url(demo);
  const reset = await fetch(`${base}/demo/reset`, { method: 'POST' });
  let state = reset.headers.get('X-Demo-State');
  assert.ok(state);

  const scored = await fetch(`${base}/projects/10/evaluations`, {
    method: 'POST', headers: { ...json, 'X-User-Id': '3', 'X-Demo-State': state },
    body: JSON.stringify({ studentId: 5, score: 95 }),
  });
  assert.equal(scored.status, 201);
  state = scored.headers.get('X-Demo-State');
  assert.ok(state);

  // Another serverless instance: empty memory, but the request brings the state.
  Database.getInstance().reset();
  const project = await (await fetch(`${base}/projects/10`, {
    headers: { 'X-User-Id': '3', 'X-Demo-State': state },
  })).json();
  assert.equal(project.evaluations.length, 1);
  assert.equal(project.average, 95);
});

test('demo state header: a malformed state is rejected', async () => {
  const res = await fetch(`${url(demo)}/projects`, { headers: { 'X-User-Id': '3', 'X-Demo-State': 'bm9wZQ==' } });
  assert.equal(res.status, 400);
});
