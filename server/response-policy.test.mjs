import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createApi } from './server.mjs';
import { RepositoryError } from './contracts.mjs';
import { RunError } from './run-repository.mjs';
import { testAccess, readerKey, operatorKey } from './test-access.mjs';
const fixtures = JSON.parse(
  await readFile(new URL('../fixtures/ch12-runs.json', import.meta.url), 'utf8'),
);
async function setup(t) {
  let fault = null;
  let revision = 0;
  const library = {
    read: async () => {
      if (fault) throw fault;
      return { personas: [], workflows: [], observation: ++revision };
    },
    savePersona: async (p) => p,
    saveWorkflow: async (draft) => ({ draft, revision: 'confirmed' }),
  };
  const receipt = { runId: fixtures.approved.id, executor: 'educational-v1', status: 'completed' };
  const runs = {
    submit: async () => {
      if (fault) throw fault;
      return receipt;
    },
    read: async () => {
      if (fault) throw fault;
      return fixtures.approved;
    },
    wasReplay: () => false,
  };
  const server = createApi(library, runs, testAccess());
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(
    () =>
      new Promise((resolve) => {
        server.close(resolve);
        server.closeAllConnections();
      }),
  );
  const base = 'http://127.0.0.1:' + server.address().port;
  const request = (path, method = 'GET', body, key = operatorKey, extra = {}) =>
    fetch(base + path, {
      method,
      headers: {
        ...(key ? { Authorization: 'Bearer ' + key } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...extra,
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  const check = async (response, status) => {
    assert.equal(response.status, status);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(response.headers.get('etag'), null);
    return response.json();
  };
  return { request, check, fault: (value) => (fault = value) };
}
test('common no-store boundary covers metadata, library, saved definitions and run success replies', async (t) => {
  const x = await setup(t);
  for (const [path, method, body, status] of [
    ['/api/workspace-access', 'GET', null, 200],
    ['/api/workflow-library', 'GET', null, 200],
    ['/api/personas/planner', 'PUT', fixtures.initial.snapshot.personas[0], 200],
    ['/api/workflows/product-plan', 'PUT', fixtures.initial.snapshot.workflow.draft, 200],
    ['/api/workflow-runs', 'POST', { fixture: true }, 201],
    ['/api/workflow-runs/' + fixtures.approved.id, 'GET', null, 200],
  ])
    await x.check(await x.request(path, method, body), status);
});
test('no-store is retained on authorization, validation, admission, conflict, missing route and storage rejections', async (t) => {
  const x = await setup(t);
  await x.check(await x.request('/api/workflow-library', 'GET', null, null), 401);
  await x.check(await x.request('/api/workflow-runs', 'POST', {}, readerKey), 403);
  await x.check(await x.request('/api/personas/planner', 'PUT', {}), 400);
  await x.check(
    await x.request(
      '/api/personas/planner',
      'PUT',
      fixtures.initial.snapshot.personas[0],
      operatorKey,
      { 'Content-Type': 'text/plain' },
    ),
    415,
  );
  await x.check(
    await x.request('/api/workflow-runs', 'POST', { padding: 'x'.repeat(1024 * 1024) }),
    413,
  );
  await x.check(await x.request('/api/unknown'), 404);
  await x.check(await x.request('/api/workflow-library', 'POST'), 405);
  for (const [status, code] of [
    [422, 'execution-limit'],
    [429, 'execution-capacity'],
    [409, 'submission-conflict'],
    [409, 'submission-pending'],
  ]) {
    x.fault(
      new RunError(
        status,
        code,
        'Controlled rejection',
        code === 'submission-pending' ? fixtures.approved.id : undefined,
      ),
    );
    const response = await x.check(await x.request('/api/workflow-runs', 'POST', {}), status);
    assert.equal(response.code, code);
  }
  x.fault(new RepositoryError('storage-failure', 'The library could not be read.'));
  await x.check(await x.request('/api/workflow-library'), 500);
});
test('repeated and conditional library GET requests reach the repository instead of a response reuse path', async (t) => {
  const x = await setup(t);
  const first = await x.check(await x.request('/api/workflow-library'), 200);
  const second = await x.check(
    await x.request('/api/workflow-library', 'GET', null, operatorKey, {
      'If-None-Match': '"old-value"',
    }),
    200,
  );
  assert.equal(first.observation, 1);
  assert.equal(second.observation, 2);
});
