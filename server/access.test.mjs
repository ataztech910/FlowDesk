import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createWorkspaceAccess, workspaceAccessFromEnvironment } from './access.mjs';
import { createApi } from './server.mjs';
import { testAccess, readerKey, operatorKey } from './test-access.mjs';
import { spawnSync } from 'node:child_process';
const auth = (key) => ({ Authorization: 'Bearer ' + key });
async function api(t) {
  const calls = { read: 0, write: 0, submit: 0 };
  const library = {
    read: async () => {
      calls.read++;
      return { personas: [], workflows: [] };
    },
    savePersona: async () => {
      calls.write++;
    },
    saveWorkflow: async () => {
      calls.write++;
    },
  };
  const runs = {
    read: async () => {
      calls.read++;
      return {};
    },
    submit: async () => {
      calls.submit++;
      return {};
    },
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
  return { base: 'http://127.0.0.1:' + server.address().port, calls };
}
test('missing and malformed runtime credentials fail closed without echoing values', () => {
  for (const config of [
    {},
    { workspaceId: 'test', readerKey, operatorKey: readerKey },
    { workspaceId: 'test', readerKey: 'short', operatorKey },
  ])
    assert.throws(() => createWorkspaceAccess(config), /configuration is missing or invalid/);
  assert.throws(() => workspaceAccessFromEnvironment({}), /configuration/);
});
test('standalone startup rejects missing access config before touching data', () => {
  const result = spawnSync(process.execPath, ['server/server.mjs'], {
    env: {
      ...process.env,
      FLOWDESK_WORKSPACE_ID: '',
      FLOWDESK_READER_KEY: '',
      FLOWDESK_OPERATOR_KEY: '',
    },
    encoding: 'utf8',
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /access configuration/);
  assert.equal(result.stdout, '');
});
test('missing or invalid grants deny every protected endpoint before repository calls', async (t) => {
  const { base, calls } = await api(t);
  for (const endpoint of [
    '/api/workflow-library',
    '/api/workflow-runs/example',
    '/api/workspace-access',
  ]) {
    for (const headers of [{}, auth('wrong-key')]) {
      const r = await fetch(base + endpoint, { headers });
      assert.equal(r.status, 401);
      assert.equal(r.headers.get('cache-control'), 'no-store');
      assert.equal((await r.json()).code, 'unauthenticated');
    }
  }
  assert.deepEqual(calls, { read: 0, write: 0, submit: 0 });
});
test('reader direct writes and submissions are forbidden even without browser restrictions', async (t) => {
  const { base, calls } = await api(t);
  for (const [method, endpoint] of [
    ['PUT', '/api/personas/one'],
    ['PUT', '/api/workflows/one'],
    ['POST', '/api/workflow-runs'],
  ]) {
    const r = await fetch(base + endpoint, {
      method,
      headers: { ...auth(readerKey), 'Content-Type': 'application/json' },
      body: '{}',
    });
    assert.equal(r.status, 403);
    assert.equal((await r.json()).code, 'forbidden');
  }
  assert.deepEqual(calls, { read: 0, write: 0, submit: 0 });
});
test('metadata and read permissions are server derived with no credential response fields', async (t) => {
  const { base, calls } = await api(t);
  for (const [key, id, canWrite] of [
    [readerKey, 'local-reader', false],
    [operatorKey, 'local-operator', true],
  ]) {
    const r = await fetch(base + '/api/workspace-access', { headers: auth(key) });
    const data = await r.json();
    assert.deepEqual(data, {
      workspaceId: 'test-workspace',
      principalId: id,
      canWrite,
      canRun: canWrite,
    });
    assert(!JSON.stringify(data).includes(key));
    assert.equal((await fetch(base + '/api/workflow-library', { headers: auth(key) })).status, 200);
  }
  assert.deepEqual(calls, { read: 2, write: 0, submit: 0 });
});
test('an authenticated invalid body is still rejected without writing', async (t) => {
  const { base, calls } = await api(t);
  const r = await fetch(base + '/api/personas/one', {
    method: 'PUT',
    headers: { ...auth(operatorKey), 'Content-Type': 'application/json' },
    body: '{}',
  });
  assert.equal(r.status, 400);
  assert.deepEqual(calls, { read: 0, write: 0, submit: 0 });
});
test('role spoofing and query credentials cannot authenticate or upgrade a reader', async (t) => {
  const { base, calls } = await api(t);
  const r = await fetch(base + '/api/workflow-runs?credential=' + encodeURIComponent(operatorKey), {
    method: 'POST',
    headers: {
      ...auth(readerKey),
      'X-Principal': 'local-operator',
      'Content-Type': 'application/json',
    },
    body: '{}',
  });
  assert.equal(r.status, 403);
  const absent = await fetch(
    base + '/api/workflow-library?credential=' + encodeURIComponent(operatorKey),
  );
  assert.equal(absent.status, 401);
  assert.deepEqual(calls, { read: 0, write: 0, submit: 0 });
});
