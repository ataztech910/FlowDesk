import { testAccess, testAccessEnv, authorizedFetch as fetch } from './test-access.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile, writeFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import ts from 'typescript';
import { Repository } from './repository.mjs';
import { RunRepository } from './run-repository.mjs';
import { executeEducationalRun } from './educational-executor.mjs';
import { workflowRunSchema, graphProblems } from './run-contracts.mjs';
import { createApi } from './server.mjs';

const fixtures = JSON.parse(
  await readFile(new URL('../fixtures/ch12-runs.json', import.meta.url), 'utf8'),
);
test('generated backend contracts are synchronized with pure TypeScript sources', async () => {
  const files = [
    'workflow-graph.rules.ts',
    'workflow-payloads.schema.ts',
    'runs/workflow-run-request.schema.ts',
    'runs/workflow-run-receipt.schema.ts',
    'runs/workflow-run.schema.ts',
  ];
  const printer = ts.createPrinter();
  const chunks = [];
  for (const file of files) {
    const source = ts.createSourceFile(
      file,
      await readFile(new URL(`../src/app/workflow-editor/${file}`, import.meta.url), 'utf8'),
      ts.ScriptTarget.ES2022,
      true,
    );
    chunks.push(
      printer.printFile(
        ts.factory.updateSourceFile(
          source,
          source.statements.filter((statement) => !ts.isImportDeclaration(statement)),
        ),
      ),
    );
  }
  const output = ts.transpileModule(chunks.join('\n'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
  }).outputText;
  const header =
    '// Generated from the pure Angular graph/payload/run schema modules. See server/README.md.\nimport { z } from "zod";\nimport { savedWorkflowSchema, personaSchema as persistedPersonaSchema } from "./contracts.mjs";\n';
  assert.equal(
    await readFile(new URL('./run-contracts.mjs', import.meta.url), 'utf8'),
    header + output,
  );
});
const testScope = { workspaceId: 'test-workspace', principalId: 'local-operator', canRun: true };
const idea = fixtures.initial.snapshot.idea;
const post = (base, request) =>
  fetch(`${base}/api/workflow-runs`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
  });
async function setup(t, options = {}) {
  const directory = await mkdtemp(join(tmpdir(), 'flowdesk-runs-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const library = new Repository(directory);
  for (const persona of fixtures.initial.snapshot.personas) await library.savePersona(persona);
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
  return {
    directory,
    library,
    runs,
    base: `http://127.0.0.1:${server.address().port}`,
    request: {
      submissionId: randomUUID(),
      workflowId: saved.draft.id,
      workflowRevision: saved.revision,
      idea,
    },
  };
}

test('shared fixtures validate and match executor output, with explicit educational outcomes', () => {
  for (const fixture of Object.values(fixtures))
    assert.equal(workflowRunSchema.safeParse(fixture).success, true);
  for (const name of ['approved', 'revision', 'failed']) {
    const expected = fixtures[name];
    const result = executeEducationalRun({ ...fixtures.initial, snapshot: expected.snapshot });
    assert.deepEqual(result, expected);
    if (name !== 'failed') {
      assert.equal(result.status, 'completed');
      assert.equal(
        result.nodeResults.find((node) => node.nodeId === 'condition').selectedOutput,
        name,
      );
      assert.equal(
        result.nodeResults.find(
          (node) => node.nodeId === (name === 'approved' ? 'revision' : 'approved'),
        ).status,
        'skipped',
      );
    } else {
      assert.equal(result.status, 'failed');
      assert.equal(result.nodeResults.find((node) => node.nodeId === 'plan').output, undefined);
      assert.equal(
        result.nodeResults.filter((node) => node.reason === 'execution-stopped').length,
        4,
      );
    }
  }
  assert.equal(
    workflowRunSchema.safeParse({ ...fixtures.approved, nodeResults: [] }).success,
    false,
  );
  assert.equal(
    workflowRunSchema.safeParse({ ...fixtures.failed, error: undefined }).success,
    false,
  );
});

test('HTTP submits/retrieves approved, revision, and failed runs with distinct identities', async (t) => {
  const { base, request } = await setup(t);
  const ids = new Set();
  for (const [input, status, branch] of [
    ['Draft release notes; Review acceptance criteria', 'completed', 'approved'],
    ['Draft release notes', 'completed', 'revision'],
    ['; ;', 'failed', undefined],
    ['Draft release notes; Review acceptance criteria', 'completed', 'approved'],
  ]) {
    const response = await post(base, { ...request, submissionId: randomUUID(), idea: input });
    assert.equal(response.status, 201);
    const receipt = await response.json();
    assert.equal(receipt.status, status);
    assert.equal(receipt.executor, 'educational-v1');
    assert.equal(ids.has(receipt.runId), false);
    ids.add(receipt.runId);
    const loaded = await fetch(`${base}/api/workflow-runs/${receipt.runId}`);
    assert.equal(loaded.status, 200);
    const run = workflowRunSchema.parse(await loaded.json());
    assert.equal(run.id, receipt.runId);
    assert.equal(run.status, status);
    assert.equal(run.executor, 'educational-v1');
    assert.equal(run.snapshot.workflow.draft.id, request.workflowId);
    assert.equal(run.snapshot.workflow.revision, request.workflowRevision);
    assert.equal(run.snapshot.idea, input);
    if (status === 'completed') {
      const approved = branch === 'approved';
      const steps = approved
        ? ['Draft release notes', 'Review acceptance criteria']
        : ['Draft release notes'];
      const expected = {
        review: {
          approved,
          feedback: approved
            ? 'Approved by educational checklist.'
            : 'Add at least two steps of ten characters each.',
          plan: { steps },
        },
      };
      const selected = run.nodeResults.find((node) => node.nodeId === branch);
      assert.equal(selected.status, 'completed');
      assert.deepEqual(selected.output, expected);
      const skipped = run.nodeResults.find(
        (node) => node.nodeId === (approved ? 'revision' : 'approved'),
      );
      assert.equal(skipped.status, 'skipped');
      assert.equal(skipped.reason, 'branch-not-selected');
      assert.equal(Object.hasOwn(skipped, 'output'), false);
      assert.deepEqual(run.nodeResults.find((node) => node.nodeId === 'plan').output, {
        plan: { steps },
      });
    } else {
      const failed = run.nodeResults.find((node) => node.nodeId === 'plan');
      assert.equal(failed.status, 'failed');
      assert.equal(failed.error.code, 'execution-failed');
      assert.equal(Object.hasOwn(failed, 'output'), false);
      assert.equal(run.error.code, 'execution-failed');
      assert.equal(run.error.nodeId, 'plan');
      const dependent = run.nodeResults.filter((node) => !['input', 'plan'].includes(node.nodeId));
      assert.equal(dependent.length, 4);
      assert.ok(
        dependent.every(
          (node) =>
            node.status === 'skipped' &&
            node.reason === 'execution-stopped' &&
            !Object.hasOwn(node, 'output'),
        ),
      );
    }
    assert.equal(
      run.nodeResults.find((node) => node.nodeId === 'condition').selectedOutput,
      branch,
    );
  }
});

test('stale, missing-persona, invalid-graph, and malformed requests create no run', async (t) => {
  const { base, library, request, directory } = await setup(t);
  const reject = async (input, status, code) => {
    const response = await post(base, input);
    assert.equal(response.status, status);
    assert.equal((await response.json()).code, code);
  };
  await reject({ ...request, workflowRevision: 'old' }, 409, 'stale-workflow');
  await reject({ ...request, workflowId: 'missing' }, 404, 'not-found');
  await reject({ ...request, idea: ' ' }, 400, 'invalid-input');
  await reject({ ...request, debug: true }, 400, 'invalid-input');
  await reject({ ...request, idea: 'a'.repeat(1024 * 1024) }, 413, 'invalid-input');
  let draft = structuredClone(fixtures.initial.snapshot.workflow.draft);
  draft.nodes.find((node) => node.kind === 'agent').personaId = 'missing';
  let saved = await library.saveWorkflow(draft);
  await reject({ ...request, workflowRevision: saved.revision }, 422, 'missing-persona');
  draft = structuredClone(fixtures.initial.snapshot.workflow.draft);
  draft.connections[0].sourcePort = 'not-a-port';
  saved = await library.saveWorkflow(draft);
  await reject({ ...request, workflowRevision: saved.revision }, 422, 'invalid-graph');
  assert.deepEqual(
    await readdir(join(directory, 'runs')).catch((error) => {
      if (error.code === 'ENOENT') return [];
      throw error;
    }),
    [],
  );
  assert.equal((await fetch(`${base}/api/workflow-runs/${randomUUID()}`)).status, 404);
  assert.equal((await fetch(`${base}/api/workflow-runs/not-a-uuid`)).status, 400);
});

test('server readiness rejects cycles, occupied inputs, absent ports and disconnected nodes', () => {
  const base = fixtures.initial.snapshot;
  const mutations = [
    (draft) => draft.connections.push({ ...draft.connections[0], id: 'duplicate' }),
    (draft) =>
      draft.connections.push({
        id: 'cycle',
        sourceNodeId: 'condition',
        sourcePort: 'approved',
        targetNodeId: 'condition',
        targetPort: 'review',
      }),
    (draft) => draft.connections.pop(),
    (draft) => draft.nodes.push({ id: 'isolated', label: 'Isolated', kind: 'output' }),
    (draft) => {
      draft.connections[0].targetPort = 'plan';
    },
    (draft) => {
      draft.nodes[0].kind = 'output';
    },
  ];
  for (const mutate of mutations) {
    const draft = structuredClone(base.workflow.draft);
    mutate(draft);
    assert.ok(graphProblems(draft, base.personas).length);
  }
});

test('execution uses edges rather than labels/order, supports fan-out and Unicode code points', () => {
  const shuffled = structuredClone(fixtures.initial);
  shuffled.snapshot.workflow.draft.nodes.reverse().forEach((node) => {
    node.label = 'Changed';
  });
  shuffled.snapshot.workflow.draft.connections.reverse();
  assert.deepEqual(executeEducationalRun(shuffled).nodeResults, fixtures.approved.nodeResults);
  shuffled.snapshot.workflow.draft.nodes.push({
    id: 'another-output',
    label: 'Fan-out',
    kind: 'output',
  });
  shuffled.snapshot.workflow.draft.connections.push({
    id: 'fanout',
    sourceNodeId: 'condition',
    sourcePort: 'approved',
    targetNodeId: 'another-output',
    targetPort: 'review',
  });
  const fanout = executeEducationalRun(shuffled);
  assert.equal(fanout.nodeResults.filter((node) => node.nodeId === 'condition').length, 1);
  assert.deepEqual(
    fanout.nodeResults.find((node) => node.nodeId === 'another-output').input,
    fanout.nodeResults.find((node) => node.nodeId === 'approved').input,
  );
  const unicode = structuredClone(fixtures.initial);
  unicode.snapshot.idea = `${String.fromCodePoint(0x1f600).repeat(5)}; Another long step`;
  assert.equal(
    executeEducationalRun(unicode).nodeResults.find((node) => node.nodeId === 'condition')
      .selectedOutput,
    'revision',
  );
});

test('snapshot remains unchanged after workflow/persona edits and uses current persona settings', async (t) => {
  const { library, runs, request } = await setup(t);
  const persona = {
    ...fixtures.initial.snapshot.personas[0],
    instructions: 'Current saved settings',
  };
  await library.savePersona(persona);
  const receipt = await runs.submit(request, testScope);
  const original = await runs.read(receipt.runId);
  assert.equal(
    original.snapshot.personas.find((item) => item.id === persona.id).instructions,
    persona.instructions,
  );
  await library.savePersona({ ...persona, instructions: 'Future settings' });
  await library.saveWorkflow({ ...original.snapshot.workflow.draft, name: 'Future workflow' });
  assert.deepEqual(await runs.read(receipt.runId), original);
});

test('capture and registration hold the same queue as library writes', async (t) => {
  let release, entered;
  const barrier = new Promise((resolve) => {
    release = resolve;
  });
  const captured = new Promise((resolve) => {
    entered = resolve;
  });
  const { library, runs, request } = await setup(t, {
    beforeRename: async (run) => {
      if (run.status === 'running') {
        entered();
        await barrier;
      }
    },
  });
  const submission = runs.submit(request, testScope);
  await captured;
  let saved = false;
  const update = library
    .savePersona({ ...fixtures.initial.snapshot.personas[0], instructions: 'Later' })
    .then(() => {
      saved = true;
    });
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(saved, false);
  release();
  const receipt = await submission;
  await update;
  assert.equal(
    (await runs.read(receipt.runId)).snapshot.personas[0].instructions,
    'Produce a plan',
  );
});

test('unexpected node failure preserves prior results and stops subsequent nodes', () => {
  const run = executeEducationalRun(fixtures.initial, {
    beforeNode: (node) => {
      if (node.id === 'review') throw new Error('private adapter details');
    },
  });
  assert.equal(run.status, 'failed');
  assert.deepEqual(run.nodeResults.slice(0, 2), fixtures.approved.nodeResults.slice(0, 2));
  assert.equal(run.nodeResults.find((node) => node.nodeId === 'review').status, 'failed');
  assert.equal(JSON.stringify(run).includes('private adapter details'), false);
});

test('terminal-write failure returns no receipt and recovery never replays execution', async (t) => {
  const { base, library, request, directory } = await setup(t, {
    beforeRename: async (run) => {
      if (run.status !== 'running') throw new Error('injected');
    },
  });
  const response = await post(base, request);
  assert.equal(response.status, 500);
  assert.equal((await response.json()).code, 'storage-failure');
  const files = (await readdir(join(directory, 'runs'))).filter((file) => file.endsWith('.json'));
  assert.equal(files.length, 1);
  const id = files[0].slice(0, -5);
  let calls = 0;
  const recovered = new RunRepository(library, {
    execute: () => {
      calls++;
      throw new Error('Must not execute');
    },
  });
  await recovered.recover();
  const run = await recovered.read(id);
  assert.equal(run.error.code, 'interrupted');
  assert.ok(
    run.nodeResults.every((node) => node.status === 'skipped' && node.reason === 'interrupted'),
  );
  assert.equal(calls, 0);
});

test('an adapter exception retains valid partial results without changing the snapshot', async (t) => {
  const { runs, request } = await setup(t, {
    execute: (run) => {
      run.nodeResults = structuredClone(fixtures.approved.nodeResults.slice(0, 2));
      run.snapshot.workflow.draft.name = 'An adapter must not change the snapshot';
      throw new Error('unexpected adapter exception');
    },
  });
  const receipt = await runs.submit(request, testScope);
  assert.equal(receipt.status, 'failed');
  const result = await runs.read(receipt.runId);
  assert.deepEqual(result.nodeResults.slice(0, 2), fixtures.approved.nodeResults.slice(0, 2));
  assert.equal(result.snapshot.workflow.draft.name, 'Product plan');
  assert.ok(result.nodeResults.slice(2).every((node) => node.reason === 'execution-stopped'));
});

async function child(t, directory) {
  const child = spawn(process.execPath, [new URL('./server.mjs', import.meta.url).pathname], {
    env: { ...process.env, ...testAccessEnv, FLOWDESK_DATA_DIR: directory, PORT: '0' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const exited = once(child, 'exit');
  const stop = async () => {
    if (child.exitCode === null) child.kill('SIGTERM');
    await exited;
  };
  t.after(stop);
  const base = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Server startup timeout')), 5000);
    let text = '';
    child.stdout.on('data', (chunk) => {
      text += chunk;
      const match = /http:\/\/127\.0\.0\.1:\d+/.exec(text);
      if (match) {
        clearTimeout(timer);
        resolve(match[0]);
      }
    });
    child.once('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.once('exit', () => {
      clearTimeout(timer);
      reject(new Error('Server exited before listening'));
    });
  });
  return { base, stop };
}
test('real process restart retains terminal outcomes and fails interrupted records without replay', async (t) => {
  const { directory, request, runs } = await setup(t);
  const first = await child(t, directory);
  const receipt = await (await post(first.base, request)).json();
  const original = await (await fetch(`${first.base}/api/workflow-runs/${receipt.runId}`)).json();
  await first.stop();
  const interrupted = {
    ...fixtures.initial,
    id: randomUUID(),
    nodeResults: fixtures.approved.nodeResults.slice(0, 2),
  };
  await runs.write(interrupted);
  const second = await child(t, directory);
  assert.deepEqual(
    await (await fetch(`${second.base}/api/workflow-runs/${receipt.runId}`)).json(),
    original,
  );
  const replay = await post(second.base, request);
  assert.equal(replay.status, 200);
  assert.deepEqual(await replay.json(), receipt);
  const recovered = await (
    await fetch(`${second.base}/api/workflow-runs/${interrupted.id}`)
  ).json();
  assert.equal(recovered.error.code, 'interrupted');
  assert.deepEqual(recovered.nodeResults.slice(0, 2), interrupted.nodeResults);
  assert.ok(recovered.nodeResults.slice(2).every((node) => node.reason === 'interrupted'));
  await second.stop();
});
test('invalid stored runs fail startup instead of being reset', async (t) => {
  const { directory, runs } = await setup(t);
  await runs.write(fixtures.initial);
  const file = join(directory, 'runs', `${fixtures.initial.id}.json`);
  await writeFile(file, '{broken');
  const processChild = spawn(
    process.execPath,
    [new URL('./server.mjs', import.meta.url).pathname],
    {
      env: { ...process.env, ...testAccessEnv, FLOWDESK_DATA_DIR: directory, PORT: '0' },
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  t.after(() => {
    if (processChild.exitCode === null) processChild.kill('SIGTERM');
  });
  let output = '';
  processChild.stdout.on('data', (data) => {
    output += data;
  });
  const [code] = await once(processChild, 'exit');
  assert.equal(code, 1);
  assert.equal(output.includes('listening'), false);
  assert.equal(await readFile(file, 'utf8'), '{broken');
});

test('failed recovery preserves the running file and rejects rather than claiming readiness', async (t) => {
  const { library, runs, directory } = await setup(t);
  await runs.write(fixtures.initial);
  const path = join(directory, 'runs', `${fixtures.initial.id}.json`);
  const original = await readFile(path, 'utf8');
  const failing = new RunRepository(library, {
    beforeRename: async () => {
      throw new Error('injected');
    },
  });
  await assert.rejects(failing.recover(), { code: 'storage-failure' });
  assert.equal(await readFile(path, 'utf8'), original);
});

test('corrupt or mismatched stored identity never yields a trusted GET result', async (t) => {
  const { base, runs, directory } = await setup(t);
  await runs.write(fixtures.approved);
  const path = join(directory, 'runs', `${fixtures.approved.id}.json`);
  for (const value of ['{}', JSON.stringify({ ...fixtures.approved, id: randomUUID() })]) {
    await writeFile(path, value);
    const response = await fetch(`${base}/api/workflow-runs/${fixtures.approved.id}`);
    assert.equal(response.status, 500);
    assert.equal((await response.json()).code, 'invalid-stored-data');
  }
});

test('description: old and descriptive historical run snapshots read without execution', () => {
  const old = structuredClone(fixtures.approved),
    raw = JSON.stringify(old);
  assert(!Object.hasOwn(workflowRunSchema.parse(old).snapshot.workflow.draft, 'description'));
  assert.equal(JSON.stringify(old), raw);
  const updated = structuredClone(old);
  updated.snapshot.workflow.draft.description = 'Recorded purpose';
  assert.equal(
    workflowRunSchema.parse(updated).snapshot.workflow.draft.description,
    'Recorded purpose',
  );
  assert.deepEqual(updated.nodeResults, old.nodeResults);
});
