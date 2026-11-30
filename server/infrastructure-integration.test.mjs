import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { spawnSync } from 'node:child_process';
import { Repository } from './repository.mjs';
import { RunRepository } from './run-repository.mjs';
import { executeEducationalRun } from './educational-executor.mjs';
import { executeIsolatedRun } from './isolated-executor.mjs';
import { createApi } from './server.mjs';
import {
  testAccess,
  testAccessEnv,
  readerKey,
  operatorKey,
  authorizedFetch as fetch,
} from './test-access.mjs';
const fixtures = JSON.parse(
  await readFile(new URL('../fixtures/ch12-runs.json', import.meta.url), 'utf8'),
);
async function setup(t, options = {}) {
  const directory = await mkdtemp(join(tmpdir(), 'ch14-infrastructure-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const library = new Repository(directory);
  for (const p of fixtures.initial.snapshot.personas) await library.savePersona(p);
  const saved = await library.saveWorkflow(fixtures.initial.snapshot.workflow.draft);
  const runs = new RunRepository(library, options);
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
  const post = (value) =>
    fetch(base + '/api/workflow-runs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(value),
    });
  return {
    directory,
    library,
    runs,
    base,
    post,
    request: {
      submissionId: randomUUID(),
      workflowId: saved.draft.id,
      workflowRevision: saved.revision,
      idea: fixtures.approved.snapshot.idea,
    },
  };
}
test('size rejection leaves zero records, bindings and dispatches and does not consume the submission identity', async (t) => {
  let calls = 0;
  const x = await setup(t, {
    execute: (run) => {
      calls++;
      return executeEducationalRun(run);
    },
  });
  const rejected = await x.post({ ...x.request, idea: '😀'.repeat(4001) });
  assert.equal(rejected.status, 422);
  assert.equal((await rejected.json()).code, 'execution-limit');
  assert.equal(calls, 0);
  assert.equal(x.runs.bindings.size, 0);
  assert.equal(x.runs.active, 0);
  assert.deepEqual(
    await readdir(join(x.directory, 'runs')).catch((e) => {
      if (e.code === 'ENOENT') return [];
      throw e;
    }),
    [],
  );
  assert.equal((await x.post(x.request)).status, 201);
  assert.equal(calls, 1);
});
test('changed workflow, revision and idea under a bound identity cannot mutate or redispatch the original run', async (t) => {
  let calls = 0;
  const x = await setup(t, {
    execute: (run) => {
      calls++;
      return executeEducationalRun(run);
    },
  });
  const receipt = await (await x.post(x.request)).json();
  const file = join(x.directory, 'runs', receipt.runId + '.json');
  const before = await readFile(file, 'utf8');
  for (const changed of [
    { workflowId: 'another-workflow' },
    { workflowRevision: 'another-revision' },
    { idea: 'Another idea' },
  ]) {
    const response = await x.post({ ...x.request, ...changed });
    assert.equal(response.status, 409);
    assert.equal((await response.json()).code, 'submission-conflict');
    assert.equal(await readFile(file, 'utf8'), before);
  }
  assert.equal(calls, 1);
  assert.equal((await readdir(join(x.directory, 'runs'))).length, 1);
});
test('worker settles before timeout commit and capacity stays occupied until terminal rename completes', async (t) => {
  let release;
  let entered;
  let workerSettled = false;
  let first = true;
  const gate = new Promise((resolve) => (release = resolve));
  const terminalEntered = new Promise((resolve) => (entered = resolve));
  t.after(() => release());
  const x = await setup(t, {
    execute: async (run) => {
      if (!first) return executeEducationalRun(run);
      first = false;
      try {
        return await executeIsolatedRun(run, {
          deadlineMs: 100,
          workerURL: new URL('data:text/javascript,while(true){}'),
        });
      } finally {
        workerSettled = true;
      }
    },
    beforeRename: async (run) => {
      if (run.error?.code === 'execution-timeout') {
        assert.equal(workerSettled, true);
        entered(run.id);
        await gate;
      }
    },
  });
  const original = x.post(x.request);
  const runId = await terminalEntered;
  assert.equal(x.runs.active, 1);
  assert.equal((await x.runs.read(runId)).status, 'running');
  const other = await x.post({ ...x.request, submissionId: randomUUID() });
  assert.equal(other.status, 429);
  assert.equal((await other.json()).code, 'execution-capacity');
  const duplicate = await x.post(x.request);
  assert.equal(duplicate.status, 409);
  assert.equal((await duplicate.json()).runId, runId);
  release();
  const response = await original;
  assert.equal(response.status, 201);
  assert.equal((await response.json()).status, 'failed');
  assert.equal((await x.runs.read(runId)).error.code, 'execution-timeout');
  assert.equal(x.runs.active, 0);
  assert.equal((await x.post({ ...x.request, submissionId: randomUUID() })).status, 201);
});
test('configured sentinels stay out of stored records, responses and captured worker diagnostics', async (t) => {
  const sentinel = 'synthetic-audit-runtime-sentinel';
  process.env.FLOWDESK_TEST_SENTINEL = sentinel;
  t.after(() => delete process.env.FLOWDESK_TEST_SENTINEL);
  const x = await setup(t);
  const response = await x.post(x.request);
  assert.equal(response.status, 201);
  const receipt = await response.json();
  const serialized = [
    JSON.stringify(receipt),
    await (await fetch(x.base + '/api/workspace-access')).text(),
    await (await fetch(x.base + '/api/workflow-library')).text(),
    await (await fetch(x.base + '/api/workflow-runs/' + receipt.runId)).text(),
    await readFile(join(x.directory, 'library.json'), 'utf8'),
    await readFile(join(x.directory, 'runs', receipt.runId + '.json'), 'utf8'),
  ].join('\n');
  for (const value of [readerKey, operatorKey, sentinel])
    assert.equal(serialized.includes(value), false);
  const source = `import {executeIsolatedRun} from ${JSON.stringify(new URL('./isolated-executor.mjs', import.meta.url).href)}; try {await executeIsolatedRun({}, {workerURL:new URL('data:text/javascript,'+encodeURIComponent("console.log('synthetic-audit-runtime-sentinel');console.error('synthetic-audit-runtime-sentinel');throw Error('synthetic-audit-runtime-sentinel');"))});}catch(error){console.log(error.message);}`;
  const child = spawnSync(process.execPath, ['--input-type=module', '-e', source], {
    encoding: 'utf8',
    timeout: 5000,
    env: { ...process.env, FLOWDESK_TEST_SENTINEL: sentinel },
  });
  assert.equal(child.status, 0);
  assert.equal((child.stdout + child.stderr).includes(sentinel), false);
  assert.match(child.stdout, /could not complete/);
});

test('conflicting durable submission bindings fail an actual startup before the server listens', async (t) => {
  const x = await setup(t);
  const receipt = await (await x.post(x.request)).json();
  const original = await x.runs.read(receipt.runId);
  await x.runs.write({ ...original, id: randomUUID() });
  const child = spawnSync(process.execPath, ['server/server.mjs'], {
    encoding: 'utf8',
    timeout: 3000,
    env: { ...process.env, ...testAccessEnv, FLOWDESK_DATA_DIR: x.directory, PORT: '0' },
  });
  assert.equal(child.status, 1);
  assert.equal(child.stdout, '');
  assert.match(child.stderr, /run recovery could not validate or persist/);
  assert.equal((await readdir(join(x.directory, 'runs'))).length, 2);
});
