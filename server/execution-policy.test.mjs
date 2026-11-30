import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile, readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { Repository } from './repository.mjs';
import { RunRepository } from './run-repository.mjs';
import { executeEducationalRun } from './educational-executor.mjs';
import { executeIsolatedRun, ExecutionDeadlineError } from './isolated-executor.mjs';
import { createApi } from './server.mjs';
import { testAccess, authorizedFetch as fetch } from './test-access.mjs';
const fixtures = JSON.parse(
  await readFile(new URL('../fixtures/ch12-runs.json', import.meta.url), 'utf8'),
);
const scope = { workspaceId: 'test-workspace', principalId: 'local-operator', canRun: true };
const worker = (source) => new URL(`data:text/javascript,${encodeURIComponent(source)}`);
async function setup(t, options = {}) {
  const directory = await mkdtemp(join(tmpdir(), 'ch14-policy-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const library = new Repository(directory);
  for (const persona of fixtures.initial.snapshot.personas) await library.savePersona(persona);
  const saved = await library.saveWorkflow(fixtures.initial.snapshot.workflow.draft);
  const runs = new RunRepository(library, options);
  const request = {
    submissionId: randomUUID(),
    workflowId: saved.draft.id,
    workflowRevision: saved.revision,
    idea: fixtures.approved.snapshot.idea,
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
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (value) =>
    fetch(base + '/api/workflow-runs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(value),
    });
  return { directory, library, runs, request, base, post };
}
test('terminal duplicate replays original receipt before revision checks and survives index rebuild', async (t) => {
  let calls = 0;
  const x = await setup(t, {
    execute: (run) => {
      calls++;
      return executeEducationalRun(run);
    },
  });
  const first = await x.post(x.request);
  assert.equal(first.status, 201);
  const receipt = await first.json();
  await x.library.saveWorkflow({
    ...fixtures.initial.snapshot.workflow.draft,
    name: 'Changed later',
  });
  const second = await x.post({ ...x.request, idea: '  ' + x.request.idea + '  ' });
  assert.equal(second.status, 200);
  assert.deepEqual(await second.json(), receipt);
  assert.equal(calls, 1);
  const restarted = new RunRepository(x.library, {
    execute: () => {
      throw Error('Must not execute');
    },
  });
  await restarted.recover();
  assert.deepEqual(await restarted.submit(x.request, scope), receipt);
  assert.equal(
    (await restarted.read(receipt.runId)).snapshot.workflow.draft.name,
    fixtures.initial.snapshot.workflow.draft.name,
  );
});
test('concurrent duplicate is pending; changed payload conflicts; unrelated work sees capacity without new records', async (t) => {
  let release, began;
  const started = new Promise((resolve) => (began = resolve));
  const x = await setup(t, {
    execute: async (run) => {
      began();
      await new Promise((resolve) => (release = resolve));
      return executeEducationalRun(run);
    },
  });
  const original = x.post(x.request);
  await started;
  const pending = await x.post(x.request);
  assert.equal(pending.status, 409);
  const known = await pending.json();
  assert.equal(known.code, 'submission-pending');
  const conflict = await x.post({ ...x.request, idea: 'Changed' });
  assert.equal(conflict.status, 409);
  assert.equal((await conflict.json()).code, 'submission-conflict');
  const capacity = await x.post({ ...x.request, submissionId: randomUUID() });
  assert.equal(capacity.status, 429);
  assert.equal((await capacity.json()).code, 'execution-capacity');
  assert.equal(
    (await readdir(join(x.directory, 'runs'))).filter((x) => x.endsWith('.json')).length,
    1,
  );
  release();
  const receipt = await (await original).json();
  assert.equal(known.runId, receipt.runId);
  assert.equal((await x.runs.read(receipt.runId)).submission.submissionId, x.request.submissionId);
});
test('Unicode normalized limits admit 4000 code points and reject 4001 without binding; missing UUID is invalid', async (t) => {
  const x = await setup(t);
  const rejected = await x.post({ ...x.request, idea: '😀'.repeat(4001) });
  assert.equal(rejected.status, 422);
  assert.equal((await rejected.json()).code, 'execution-limit');
  assert.equal(x.runs.bindings.size, 0);
  const { submissionId, ...missing } = x.request;
  assert.equal((await x.post(missing)).status, 400);
  const accepted = await x.post({ ...x.request, idea: '  ' + '😀'.repeat(4000) + '  ' });
  assert.equal(accepted.status, 201);
});
test('durable registration precedes dispatch and initial-write failure leaves no binding or execution', async (t) => {
  let calls = 0;
  const x = await setup(t, {
    beforeRename: (run) => {
      if (run.status === 'running') throw Error('Synthetic');
    },
    execute: () => {
      calls++;
    },
  });
  assert.equal((await x.post(x.request)).status, 500);
  assert.equal(calls, 0);
  assert.equal(x.runs.bindings.size, 0);
  assert.equal(x.runs.active, 0);
  const y = await setup(t, {
    execute: async (run) => {
      const stored = JSON.parse(
        await readFile(join(y.directory, 'runs', run.id + '.json'), 'utf8'),
      );
      assert.equal(stored.status, 'running');
      assert.deepEqual(stored.submission, run.submission);
      return executeEducationalRun(run);
    },
  });
  assert.equal((await y.post(y.request)).status, 201);
});
test('CPU-bound worker terminates while API stays responsive; terminal timeout releases capacity and cannot change later', async (t) => {
  const x = await setup(t, {
    execute: (run) => executeIsolatedRun(run, { workerURL: worker('while (true) {}') }),
  });
  const start = performance.now();
  const pending = x.post(x.request);
  // Wait for registration without consuming the execution timer in the API loop.
  while (x.runs.active === 0) await new Promise((resolve) => setTimeout(resolve, 5));
  const readStart = performance.now();
  assert.equal((await fetch(x.base + '/api/workflow-library')).status, 200);
  assert.ok(performance.now() - readStart < 1000);
  const response = await pending;
  const elapsed = performance.now() - start;
  assert.equal(response.status, 201);
  const receipt = await response.json();
  const record = await x.runs.read(receipt.runId);
  assert.ok(elapsed >= 4900);
  assert.ok(elapsed < 10000);
  assert.equal(record.error.code, 'execution-timeout');
  assert.ok(record.nodeResults.every((n) => n.reason === 'execution-timeout'));
  assert.equal(x.runs.active, 0);
  assert.deepEqual(await x.runs.read(receipt.runId), record);
  t.diagnostic(JSON.stringify({ deadlineMs: 5000, observedMs: Math.round(elapsed) }));
});
test('worker empty environment and sanitized crash do not expose configured sentinels', async (t) => {
  process.env.FLOWDESK_TEST_SENTINEL = 'synthetic-secret-boundary';
  t.after(() => delete process.env.FLOWDESK_TEST_SENTINEL);
  const result = await executeIsolatedRun(fixtures.initial, {
    workerURL: worker(
      "import {parentPort} from 'node:worker_threads'; parentPort.postMessage(Object.keys(process.env));",
    ),
  });
  assert.deepEqual(result, []);
  const x = await setup(t, {
    execute: (run) =>
      executeIsolatedRun(run, { workerURL: worker("throw Error('synthetic-secret-boundary');") }),
  });
  const receipt = await (await x.post(x.request)).json();
  const run = await x.runs.read(receipt.runId);
  assert.equal(run.error.code, 'execution-failed');
  assert.ok(!JSON.stringify(run).includes('synthetic-secret-boundary'));
});
test('worker message before a hung exit cannot bypass the termination deadline', async () => {
  await assert.rejects(
    executeIsolatedRun(fixtures.initial, {
      deadlineMs: 100,
      workerURL: worker(
        "import { parentPort } from 'node:worker_threads'; parentPort.postMessage('late candidate'); while(true){}",
      ),
    }),
    ExecutionDeadlineError,
  );
});
test('startup interruption replays a failed receipt without execution and conflicting bindings fail recovery', async (t) => {
  const x = await setup(t);
  const initial = {
    ...fixtures.initial,
    id: randomUUID(),
    submission: { ...scope, submissionId: x.request.submissionId },
  };
  delete initial.submission.canRun;
  initial.snapshot.workflow.revision = x.request.workflowRevision;
  initial.snapshot.idea = x.request.idea;
  await x.runs.write(initial);
  let calls = 0;
  const recovered = new RunRepository(x.library, {
    execute: () => {
      calls++;
    },
  });
  await recovered.recover();
  const receipt = await recovered.submit(x.request, scope);
  assert.equal(receipt.status, 'failed');
  assert.equal((await recovered.read(receipt.runId)).error.code, 'interrupted');
  assert.equal(calls, 0);
  const duplicate = { ...(await recovered.read(receipt.runId)), id: randomUUID() };
  await recovered.write(duplicate);
  await assert.rejects(
    new RunRepository(x.library).recover(),
    (e) => e.code === 'invalid-stored-data',
  );
});
test('terminal persistence failure retains capacity and registered binding until recovery, without redispatch', async (t) => {
  let calls = 0;
  const x = await setup(t, {
    beforeRename: (run) => {
      if (run.status !== 'running') throw Error('Synthetic');
    },
    execute: (run) => {
      calls++;
      return executeEducationalRun(run);
    },
  });
  assert.equal((await x.post(x.request)).status, 500);
  assert.equal(x.runs.active, 1);
  assert.equal((await x.post(x.request)).status, 409);
  assert.equal(calls, 1);
});
test('node and connection admission bounds create no run or binding', async (t) => {
  for (const kind of ['nodes', 'connections']) {
    const x = await setup(t);
    const draft = structuredClone(fixtures.initial.snapshot.workflow.draft);
    if (kind === 'nodes')
      for (let i = 0; i < 27; i++)
        draft.nodes.push({ id: 'extra' + i, label: 'Extra ' + i, kind: 'output' });
    else
      for (let i = 0; i < 60; i++)
        draft.connections.push({ ...draft.connections[0], id: 'extra' + i });
    const saved = await x.library.saveWorkflow(draft);
    const response = await x.post({ ...x.request, workflowRevision: saved.revision });
    assert.equal(response.status, 422);
    assert.equal((await response.json()).code, 'execution-limit');
    assert.equal(x.runs.bindings.size, 0);
  }
});
test('controlled provider failure is a recorded terminal outcome, not a transport error', async (t) => {
  const x = await setup(t, {
    execute: (run) => ({
      ...run,
      status: 'failed',
      error: { code: 'provider-failure', message: 'Controlled provider classification fixture.' },
      nodeResults: run.snapshot.workflow.draft.nodes.map((node) => ({
        nodeId: node.id,
        status: 'skipped',
        reason: 'execution-stopped',
      })),
    }),
  });
  const response = await x.post(x.request);
  assert.equal(response.status, 201);
  const receipt = await response.json();
  assert.equal(receipt.status, 'failed');
  assert.equal((await x.runs.read(receipt.runId)).error.code, 'provider-failure');
});
