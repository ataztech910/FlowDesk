import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdtemp, rm, access, chmod } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { randomUUID } from 'node:crypto';
import { executeAdkWorkflow } from './adk-runtime.mjs';
import { runAgentProcess, AgentCompletionError, ExecutionSettlementError } from './adk-process.mjs';
import { ExecutionDeadlineError } from './isolated-executor.mjs';
import { assertClaudeProfile, runtimeFromEnvironment } from './runtime-configuration.mjs';
import { workflowRunSchema } from './run-contracts.mjs';
import { Repository } from './repository.mjs';
import { RunRepository } from './run-repository.mjs';
const fixture = JSON.parse(
  await readFile(new URL('../fixtures/ch12-runs.json', import.meta.url), 'utf8'),
);
const metadata = {
  provider: 'claude',
  requestedModel: 'sonnet',
  adkVersion: '2.3.0',
  kitanaAdkVersion: '0.1.11',
  kitanaCoreVersion: '0.1.8',
  claudeCliVersion: '2.1.239',
  nodeVersion: '26.8.1',
};
const scope = { workspaceId: 'controlled-workspace', principalId: 'local-operator', canRun: true };
function initial() {
  const r = structuredClone(fixture.initial);
  r.executor = 'adk-kitana-claude-v1';
  r.runtime = structuredClone(metadata);
  for (const p of r.snapshot.personas) p.modelProfile = { provider: 'claude', model: 'sonnet' };
  return r;
}
const accepted = async (payload) => ({
  text: JSON.stringify(
    payload.name === 'Analyst'
      ? { steps: ['Define release requirements', 'Review acceptance criteria'] }
      : { approved: true, feedback: 'Controlled review', plan: payload.input.plan },
  ),
  reportedModels: ['controlled-claude'],
});
async function directory(t) {
  const d = await mkdtemp(join(tmpdir(), 'flowdesk-adk-test-'));
  t.after(() => rm(d, { recursive: true, force: true }));
  return d;
}
async function setup(t, { call = accepted, runtime } = {}) {
  const dir = await directory(t),
    library = new Repository(dir),
    record = initial();
  for (const p of record.snapshot.personas) await library.savePersona(p);
  const workflow = await library.saveWorkflow(record.snapshot.workflow.draft);
  let calls = 0;
  const selected = runtime ?? {
    executor: 'adk-kitana-claude-v1',
    admit: assertClaudeProfile,
    ready: async () => structuredClone(metadata),
    execute: (r) =>
      executeAdkWorkflow(
        r,
        {},
        {
          call: async (...args) => {
            calls++;
            return call(...args);
          },
        },
      ),
  };
  const runs = new RunRepository(library, { runtime: selected });
  const request = {
    submissionId: randomUUID(),
    workflowId: workflow.draft.id,
    workflowRevision: workflow.revision,
    idea: 'Controlled release idea',
  };
  return {
    dir,
    library,
    runs,
    request,
    get calls() {
      return calls;
    },
  };
}
test('Claude profile follows identities and ports, independent of labels and array order', () => {
  const r = initial();
  r.snapshot.workflow.draft.nodes.reverse();
  r.snapshot.workflow.draft.nodes.forEach((n) => (n.label = 'Unrelated label'));
  assert.doesNotThrow(() => assertClaudeProfile(r.snapshot.workflow, r.snapshot.personas));
});
test('unsupported temperature/provider/model/topology create no record, binding or dispatch', async (t) => {
  for (const change of [
    (p) => (p.modelProfile.temperature = 0),
    (p) => (p.modelProfile.provider = 'other'),
    (p) => (p.modelProfile.model = 'other'),
  ]) {
    const x = await setup(t);
    const lib = await x.library.read();
    change(lib.personas[0]);
    await x.library.savePersona(lib.personas[0]);
    await assert.rejects(
      x.runs.submit(x.request, scope),
      (e) => e.code === 'unsupported-runtime-profile' && e.status === 422,
    );
    assert.equal(x.calls, 0);
    assert.equal(x.runs.bindings.size, 0);
    assert.equal(x.runs.active, 0);
  }
  const r = initial();
  r.snapshot.workflow.draft.nodes.push({ id: 'extra', label: 'Extra', kind: 'input' });
  assert.throws(
    () => assertClaudeProfile(r.snapshot.workflow, r.snapshot.personas),
    (e) => e.code === 'unsupported-runtime-profile',
  );
});
test('missing Claude binary fails admission without educational fallback or a new binding', async (t) => {
  const x = await setup(t, {
    runtime: runtimeFromEnvironment({
      FLOWDESK_EXECUTOR: 'adk-kitana-claude-v1',
      FLOWDESK_CLAUDE_BIN: '/nonexistent/claude',
    }),
  });
  await assert.rejects(
    x.runs.submit(x.request, scope),
    (e) => e.code === 'runtime-unavailable' && e.status === 503,
  );
  assert.equal(x.runs.bindings.size, 0);
  assert.equal(x.runs.active, 0);
});
test('captured Claude run persists, replays after runtime change and survives restart without redispatch', async (t) => {
  const x = await setup(t),
    receipt = await x.runs.submit(x.request, scope),
    record = await x.runs.read(receipt.runId);
  assert.equal(receipt.executor, 'adk-kitana-claude-v1');
  assert.equal(record.status, 'completed');
  assert.equal(record.nodeResults.filter((n) => n.status === 'completed').length, 5);
  assert.equal(record.nodeResults.filter((n) => n.status === 'skipped').length, 1);
  assert.equal(x.calls, 2);
  assert.deepEqual(record.runtime, metadata);
  const restarted = new RunRepository(x.library);
  await restarted.recover();
  assert.deepEqual(await restarted.submit(x.request, scope), receipt);
  assert.equal(x.calls, 2);
  assert.deepEqual(await restarted.read(receipt.runId), record);
  await assert.rejects(
    restarted.submit({ ...x.request, idea: 'Different' }, scope),
    (e) => e.code === 'submission-conflict',
  );
});
test('malformed, extra-key and oversized model outputs fail once with no fabricated plan', async (t) => {
  for (const text of [
    '{',
    JSON.stringify({ steps: ['one', 'two'], extra: true }),
    'x'.repeat(32769),
  ]) {
    const x = await setup(t, { call: async () => ({ text, reportedModels: ['controlled'] }) });
    const receipt = await x.runs.submit(x.request, scope),
      r = await x.runs.read(receipt.runId);
    assert.equal(x.calls, 1);
    assert.equal(r.error.code, 'invalid-model-output');
    assert.equal(r.nodeResults.find((n) => n.status === 'failed').output, undefined);
    assert.equal(r.nodeResults.filter((n) => n.reason === 'execution-stopped').length, 4);
  }
});
test('review may not replace the accepted plan, which remains stored unchanged', async (t) => {
  const x = await setup(t, {
    call: async (p) =>
      p.name === 'Analyst'
        ? accepted(p)
        : {
            text: JSON.stringify({
              approved: true,
              feedback: 'Changed',
              plan: { steps: ['different first step', 'different second step'] },
            }),
            reportedModels: ['controlled'],
          },
  });
  const receipt = await x.runs.submit(x.request, scope),
    r = await x.runs.read(receipt.runId);
  assert.equal(x.calls, 2);
  assert.equal(r.error.code, 'invalid-model-output');
  assert.equal(r.error.nodeId, 'review');
  assert.deepEqual(r.nodeResults.find((n) => n.nodeId === 'plan').output.plan.steps, [
    'Define release requirements',
    'Review acceptance criteria',
  ]);
  assert.equal(r.nodeResults.find((n) => n.nodeId === 'review').output, undefined);
});
test('provider failure is a recorded domain result and leaks no exception details', async (t) => {
  const x = await setup(t, {
    call: async () => {
      throw new AgentCompletionError();
    },
  });
  const r = await x.runs.read((await x.runs.submit(x.request, scope)).runId);
  assert.equal(r.error.code, 'provider-failure');
  assert.equal(r.error.nodeId, 'plan');
  assert.equal(x.calls, 1);
  assert.equal(x.runs.active, 0);
});
test('node timeout retains accepted earlier nodes, skips unfinished nodes and settles before persistence', async (t) => {
  const x = await setup(t, {
    call: async () => {
      throw new ExecutionDeadlineError();
    },
  });
  const r = await x.runs.read((await x.runs.submit(x.request, scope)).runId);
  assert.equal(r.error.code, 'execution-timeout');
  assert.equal(r.nodeResults.find((n) => n.nodeId === 'input').status, 'completed');
  assert.equal(r.nodeResults.find((n) => n.nodeId === 'plan').reason, 'execution-timeout');
  assert.equal(x.runs.active, 0);
});
test('conditional runtime metadata and per-Agent model metadata are enforced on retained records', async () => {
  const r = initial();
  delete r.runtime;
  assert.equal(workflowRunSchema.safeParse(r).success, false);
  const done = await executeAdkWorkflow(initial(), {}, { call: accepted });
  delete done.nodeResults.find((n) => n.nodeId === 'plan').reportedModels;
  assert.equal(workflowRunSchema.safeParse(done).success, false);
  assert.equal(workflowRunSchema.safeParse(fixture.approved).success, true);
});
test('actual runtime host receives an allowlisted environment and removes its private directory', async (t) => {
  const d = await directory(t),
    host = join(d, 'environment.mjs');
  await writeFile(
    host,
    `process.once('message',()=>process.send({text:JSON.stringify({keys:Object.keys(process.env),cwd:process.cwd(),user:process.env.USER}),reportedModels:['controlled']},()=>process.exit(0)));`,
  );
  const r = await runAgentProcess(
    {},
    {
      environment: {
        PATH: process.env.PATH,
        HOME: process.env.HOME,
        USER: 'synthetic-host-user',
        PRIVATE_SYNTHETIC_SECRET: 'must-not-cross',
      },
    },
    { hostURL: pathToFileURL(host) },
  );
  const seen = JSON.parse(r.text);
  assert(!seen.keys.includes('PRIVATE_SYNTHETIC_SECRET'));
  assert.equal(seen.user, 'synthetic-host-user');
  await assert.rejects(access(seen.cwd), (e) => e.code === 'ENOENT');
});
test('a candidate message cannot bypass a hung host and its termination deadline', async (t) => {
  const d = await directory(t),
    host = join(d, 'hung.mjs');
  await writeFile(
    host,
    `process.on('SIGTERM',()=>{});process.once('message',()=>{process.send({text:'{}',reportedModels:['controlled']});setInterval(()=>{},1000);});`,
  );
  await assert.rejects(
    runAgentProcess(
      {},
      { environment: { PATH: process.env.PATH } },
      { hostURL: pathToFileURL(host), timeoutMs: 350, graceMs: 30 },
    ),
    ExecutionDeadlineError,
  );
});
test('deadline terminates a real TERM-resistant descendant before returning', async (t) => {
  const d = await directory(t),
    host = join(d, 'descendant.mjs'),
    note = join(d, 'pid');
  await writeFile(
    host,
    `import{spawn}from'node:child_process';import{writeFileSync}from'node:fs';process.once('message',()=>{const c=spawn(process.execPath,['-e',"process.on('SIGTERM',()=>{});setInterval(()=>{},1000)"],{stdio:'ignore'});writeFileSync(${JSON.stringify(note)},String(c.pid));setInterval(()=>{},1000);});`,
  );
  await assert.rejects(
    runAgentProcess(
      {},
      { environment: { PATH: process.env.PATH } },
      { hostURL: pathToFileURL(host), timeoutMs: 500, graceMs: 50 },
    ),
    ExecutionDeadlineError,
  );
  const pid = Number(await readFile(note, 'utf8'));
  assert.throws(
    () => process.kill(pid, 0),
    (e) => e.code === 'ESRCH',
  );
});
test('real ADK and Kitana use the restricted CLI transport with a controlled completion', async (t) => {
  const d = await directory(t),
    cli = join(d, 'controlled-claude'),
    audit = join(d, 'flags.json');
  await writeFile(
    cli,
    `#!/usr/bin/env node\nimport{writeFileSync}from'node:fs';let input='';process.stdin.on('data',x=>input+=x);process.stdin.on('end',()=>{writeFileSync(${JSON.stringify(audit)},JSON.stringify({args:process.argv.slice(2),env:Object.keys(process.env)}));console.log(JSON.stringify({type:'result',is_error:false,num_turns:1,result:JSON.stringify({steps:['Controlled plan one','Controlled plan two']}),usage:{input_tokens:0,output_tokens:0},modelUsage:{'controlled-claude':{}}}));});\n`,
  );
  await chmod(cli, 0o700);
  const r = await runAgentProcess(
    { name: 'Analyst', instruction: 'Return a plan.', input: { idea: 'Synthetic' } },
    {
      cli,
      environment: {
        PATH: process.env.PATH,
        HOME: process.env.HOME,
        API_SECRET_SENTINEL: 'must-not-cross',
      },
    },
  );
  assert.deepEqual(JSON.parse(r.text).steps, ['Controlled plan one', 'Controlled plan two']);
  assert.deepEqual(r.reportedModels, ['controlled-claude']);
  const a = JSON.parse(await readFile(audit, 'utf8'));
  assert(a.args.includes('--safe-mode'));
  assert(a.args.includes('--no-session-persistence'));
  assert.equal(a.args[a.args.indexOf('--tools') + 1], '');
  assert(a.args.includes('--strict-mcp-config'));
  assert(!a.env.includes('API_SECRET_SENTINEL'));
});
test('unconfirmed local settlement keeps capacity and the original pending binding', async (t) => {
  const { ExecutionSettlementError } = await import('./adk-process.mjs');
  const x = await setup(t);
  x.runs.execute = async () => {
    throw new ExecutionSettlementError('Controlled unsettled group');
  };
  await assert.rejects(x.runs.submit(x.request, scope), ExecutionSettlementError);
  assert.equal(x.runs.active, 1);
  assert.equal(x.runs.bindings.size, 1);
  await assert.rejects(x.runs.submit(x.request, scope), (e) => e.code === 'submission-pending');
  await assert.rejects(
    x.runs.submit({ ...x.request, submissionId: randomUUID() }, scope),
    (e) => e.code === 'execution-capacity',
  );
});
test('an adapter cannot replace captured executor/runtime identity', async (t) => {
  const x = await setup(t);
  x.runs.execute = async (r) => {
    const done = await executeAdkWorkflow(r, {}, { call: accepted });
    done.runtime.adkVersion = 'changed';
    return done;
  };
  const r = await x.runs.read((await x.runs.submit(x.request, scope)).runId);
  assert.equal(r.status, 'failed');
  assert.equal(r.error.code, 'execution-failed');
  assert.deepEqual(r.runtime, metadata);
});

// Mapping expectations are declared independently of the adapter's traversal.
for (const approved of [true, false]) {
  test(`mapping routes the validated ${approved ? 'approved' : 'revision'} review and preserves every payload`, async () => {
    const captured = initial();
    captured.snapshot.idea = 'Independent mapping input';
    const before = structuredClone(captured),
      seen = [];
    const plan = { steps: ['Specify the release checklist', 'Confirm the review outcome'] };
    const review = {
      approved,
      feedback: approved
        ? 'The word revision does not choose the branch.'
        : 'The word approved does not choose the branch.',
      plan,
    };
    const result = await executeAdkWorkflow(
      captured,
      {},
      {
        call: async (payload) => {
          seen.push(structuredClone(payload));
          return {
            text: JSON.stringify(payload.name === 'Analyst' ? plan : review),
            reportedModels: [payload.name === 'Analyst' ? 'controlled-plan' : 'controlled-review'],
          };
        },
      },
    );
    assert.deepEqual(captured, before, 'Execution cannot rewrite the captured input record');
    assert.deepEqual(
      seen.map((p) => ({ name: p.name, input: p.input })),
      [
        { name: 'Analyst', input: { idea: 'Independent mapping input' } },
        { name: 'Reviewer', input: { plan } },
      ],
    );
    const byId = new Map(result.nodeResults.map((n) => [n.nodeId, n]));
    const expected = {
      input: {
        input: { idea: 'Independent mapping input' },
        output: { idea: 'Independent mapping input' },
      },
      plan: {
        input: { idea: 'Independent mapping input' },
        output: { plan },
        reportedModels: ['controlled-plan'],
      },
      review: { input: { plan }, output: { review }, reportedModels: ['controlled-review'] },
      condition: {
        input: { review },
        output: { review },
        selectedOutput: approved ? 'approved' : 'revision',
      },
      [approved ? 'approved' : 'revision']: { input: { review }, output: { review } },
    };
    assert.equal(result.status, 'completed');
    assert.equal(byId.size, 6);
    for (const [nodeId, fields] of Object.entries(expected)) {
      assert.deepEqual(byId.get(nodeId), { nodeId, status: 'completed', ...fields });
    }
    const inactive = approved ? 'revision' : 'approved';
    assert.deepEqual(byId.get(inactive), {
      nodeId: inactive,
      status: 'skipped',
      reason: 'branch-not-selected',
    });
  });
}

test('mapping executes renamed identities with reversed node, connection and persona arrays', async () => {
  const captured = initial();
  const ids = {
    input: 'source-z',
    plan: 'worker-y',
    review: 'worker-x',
    condition: 'gate-w',
    approved: 'sink-v',
    revision: 'sink-u',
  };
  const draft = captured.snapshot.workflow.draft;
  for (const node of draft.nodes) {
    node.id = ids[node.id];
    node.label = 'Same uninformative label';
    if (node.personaId) node.personaId = 'captured-' + node.personaId;
  }
  for (const edge of draft.connections) {
    edge.id = 'edge-' + edge.id;
    edge.sourceNodeId = ids[edge.sourceNodeId];
    edge.targetNodeId = ids[edge.targetNodeId];
  }
  for (const persona of captured.snapshot.personas) persona.id = 'captured-' + persona.id;
  draft.nodes.reverse();
  draft.connections.reverse();
  captured.snapshot.personas.reverse();
  assertClaudeProfile(captured.snapshot.workflow, captured.snapshot.personas);
  const seen = [];
  const result = await executeAdkWorkflow(
    captured,
    {},
    {
      call: async (payload) => {
        seen.push(payload.name);
        return accepted(payload);
      },
    },
  );
  assert.deepEqual(seen, ['Analyst', 'Reviewer']);
  assert.equal(result.nodeResults.find((n) => n.nodeId === 'gate-w').selectedOutput, 'approved');
  assert.equal(result.nodeResults.find((n) => n.nodeId === 'sink-u').status, 'skipped');
  assert.deepEqual(
    result.nodeResults.find((n) => n.nodeId === 'sink-v').output,
    result.nodeResults.find((n) => n.nodeId === 'worker-x').output,
  );
  assert.deepEqual(new Set(result.nodeResults.map((n) => n.nodeId)), new Set(Object.values(ids)));
});

test('mapping resolves each captured persona by reference and passes only the operation input', async () => {
  const captured = initial(),
    draft = captured.snapshot.workflow.draft;
  const planner = captured.snapshot.personas.find(
    (p) => p.id === draft.nodes.find((n) => n.operation === 'plan').personaId,
  );
  const reviewer = captured.snapshot.personas.find(
    (p) => p.id === draft.nodes.find((n) => n.operation === 'review').personaId,
  );
  planner.role = 'Distinct planning role';
  planner.instructions = 'Captured planning instruction 731';
  reviewer.role = 'Distinct reviewing role';
  reviewer.instructions = 'Captured reviewing instruction 924';
  captured.snapshot.personas.reverse();
  const seen = [];
  await executeAdkWorkflow(
    captured,
    {},
    {
      call: async (payload) => {
        seen.push(structuredClone(payload));
        return accepted(payload);
      },
    },
  );
  assert(seen[0].instruction.includes(planner.role));
  assert(seen[0].instruction.includes(planner.instructions));
  assert(!seen[0].instruction.includes(reviewer.instructions));
  assert(seen[1].instruction.includes(reviewer.role));
  assert(seen[1].instruction.includes(reviewer.instructions));
  assert(!seen[1].instruction.includes(planner.instructions));
  assert.deepEqual(Object.keys(seen[0].input), ['idea']);
  assert.deepEqual(Object.keys(seen[1].input), ['plan']);
});

test('mapping rejects nonboolean and extra-key reviews before activating any branch', async () => {
  for (const invalid of [
    (plan) => ({ approved: 'false', feedback: 'Boolean required', plan }),
    (plan) => ({ approved: false, feedback: 'Extra branch key', plan, selectedOutput: 'approved' }),
  ]) {
    let calls = 0;
    const result = await executeAdkWorkflow(
      initial(),
      {},
      {
        call: async (payload) => {
          calls++;
          return payload.name === 'Analyst'
            ? accepted(payload)
            : {
                text: JSON.stringify(invalid(payload.input.plan)),
                reportedModels: ['controlled'],
              };
        },
      },
    );
    assert.equal(calls, 2);
    assert.equal(result.error.code, 'invalid-model-output');
    assert.equal(result.error.nodeId, 'review');
    assert.equal(result.nodeResults.find((n) => n.nodeId === 'plan').status, 'completed');
    const review = result.nodeResults.find((n) => n.nodeId === 'review');
    assert.equal(review.status, 'failed');
    assert.equal(review.output, undefined);
    for (const nodeId of ['condition', 'approved', 'revision']) {
      assert.deepEqual(
        result.nodeResults.find((n) => n.nodeId === nodeId),
        { nodeId, status: 'skipped', reason: 'execution-stopped' },
      );
    }
  }
});

for (const failure of ['provider', 'timeout']) {
  test(`mapping retains the accepted plan when Reviewer ends with ${failure}`, async (t) => {
    const x = await setup(t, {
      call: async (payload) => {
        if (payload.name === 'Analyst') return accepted(payload);
        if (failure === 'provider') throw new AgentCompletionError();
        throw new ExecutionDeadlineError();
      },
    });
    const receipt = await x.runs.submit(x.request, scope),
      record = await x.runs.read(receipt.runId);
    assert.equal(x.calls, 2);
    assert.equal(x.runs.active, 0);
    assert.equal(
      record.error.code,
      failure === 'provider' ? 'provider-failure' : 'execution-timeout',
    );
    const plan = record.nodeResults.find((n) => n.nodeId === 'plan');
    assert.equal(plan.status, 'completed');
    assert.deepEqual(plan.output, {
      plan: { steps: ['Define release requirements', 'Review acceptance criteria'] },
    });
    assert.deepEqual(plan.reportedModels, ['controlled-claude']);
    assert.equal(record.nodeResults.find((n) => n.nodeId === 'input').status, 'completed');
    for (const nodeId of ['condition', 'approved', 'revision']) {
      assert.deepEqual(
        record.nodeResults.find((n) => n.nodeId === nodeId),
        {
          nodeId,
          status: 'skipped',
          reason: failure === 'provider' ? 'execution-stopped' : 'execution-timeout',
        },
      );
    }
    assert.equal(record.nodeResults.find((n) => n.nodeId === 'review').output, undefined);
    assert.deepEqual(await x.runs.read(receipt.runId), record);
  });
}

test('retained schema rejects forged connected inputs, branch choices and output payloads', async () => {
  const valid = await executeAdkWorkflow(initial(), {}, { call: accepted });
  const changes = [
    (r) => {
      r.nodeResults.find((n) => n.nodeId === 'review').input.plan.steps[0] =
        'Unconnected replacement';
    },
    (r) => {
      r.nodeResults.find((n) => n.nodeId === 'condition').selectedOutput = 'revision';
    },
    (r) => {
      r.nodeResults.find((n) => n.nodeId === 'approved').output.review.feedback =
        'Unforwarded replacement';
    },
    (r) => {
      r.nodeResults.find((n) => n.nodeId === 'revision').output = r.nodeResults.find(
        (n) => n.nodeId === 'review',
      ).output;
    },
  ];
  for (const change of changes) {
    const forged = structuredClone(valid);
    change(forged);
    assert.equal(workflowRunSchema.safeParse(forged).success, false);
  }
});

// OS control failures are injected only at the trusted parent boundary; hosts are real processes.
async function settlementHost(t, { hang = false, overflow = false } = {}) {
  const d = await mkdtemp(join(tmpdir(), 'flowdesk-control-test-'));
  const host = join(d, 'host.mjs'),
    note = join(d, 'owned.json');
  await writeFile(
    host,
    `import{writeFileSync}from'node:fs';process.on('SIGTERM',()=>{});process.once('message',()=>{writeFileSync(${JSON.stringify(note)},JSON.stringify({pid:process.pid,cwd:process.cwd()}));${overflow ? "process.stdout.write('x'.repeat(300000));" : ''}process.send({text:'{}',reportedModels:['controlled']},()=>{${hang || overflow ? '' : 'process.exit(0);'}});${hang || overflow ? 'setInterval(()=>{},1000);' : ''}});`,
  );
  t.after(async () => {
    try {
      const owned = JSON.parse(await readFile(note, 'utf8'));
      try {
        process.kill(-owned.pid, 'SIGKILL');
      } catch (error) {
        if (error.code !== 'ESRCH') throw error;
      }
      const end = Date.now() + 2000;
      let alive = true;
      while (alive && Date.now() < end) {
        try {
          process.kill(owned.pid, 0);
        } catch (error) {
          if (error.code === 'ESRCH') alive = false;
          else throw error;
        }
        if (alive) await new Promise((resolve) => setTimeout(resolve, 20));
      }
      assert.equal(alive, false, 'Controlled host must be removed by the test owner');
      assert(owned.cwd.includes('flowdesk-agent-'));
      await rm(owned.cwd, { recursive: true, force: true });
    } finally {
      await rm(d, { recursive: true, force: true });
    }
  });
  return { hostURL: pathToFileURL(host), note };
}
for (const code of ['EPERM', 'EIO']) {
  test(
    `persistent ${code} group probes cannot accept even a valid exited-host candidate`,
    { timeout: 5000 },
    async (t) => {
      const host = await settlementHost(t);
      let probes = 0;
      await assert.rejects(
        runAgentProcess(
          {},
          {},
          {
            ...host,
            timeoutMs: 1000,
            graceMs: 20,
            settlementMs: 60,
            kill: (pid, signal) => {
              if (signal === 0) {
                probes++;
                throw Object.assign(new Error('Private probe details'), { code });
              }
              return process.kill(pid, signal);
            },
          },
        ),
        ExecutionSettlementError,
      );
      assert(probes > 1);
      const owned = JSON.parse(await readFile(host.note, 'utf8'));
      await access(owned.cwd); // Private work directory is retained while settlement is unconfirmed.
    },
  );
}
test(
  'denied TERM and KILL after deadline return bounded settlement uncertainty without uncaught callbacks',
  { timeout: 5000 },
  async (t) => {
    const host = await settlementHost(t, { hang: true }),
      signals = [];
    await assert.rejects(
      runAgentProcess(
        {},
        {},
        {
          ...host,
          timeoutMs: 200,
          graceMs: 20,
          settlementMs: 60,
          kill: (pid, signal) => {
            if (signal !== 0) {
              signals.push(signal);
              throw Object.assign(new Error('Private signal details'), { code: 'EPERM' });
            }
            return process.kill(pid, signal);
          },
        },
      ),
      ExecutionSettlementError,
    );
    assert.deepEqual(signals, ['SIGTERM', 'SIGKILL']);
  },
);
test(
  'a denied TERM still escalates to KILL and accepts timeout only after confirmed local absence',
  { timeout: 5000 },
  async (t) => {
    const host = await settlementHost(t, { hang: true }),
      signals = [];
    await assert.rejects(
      runAgentProcess(
        {},
        {},
        {
          ...host,
          timeoutMs: 200,
          graceMs: 20,
          settlementMs: 1000,
          kill: (pid, signal) => {
            if (signal !== 0) signals.push(signal);
            if (signal === 'SIGTERM')
              throw Object.assign(new Error('Denied TERM'), { code: 'EPERM' });
            return process.kill(pid, signal);
          },
        },
      ),
      ExecutionDeadlineError,
    );
    assert.deepEqual(signals, ['SIGTERM', 'SIGKILL']);
    const owned = JSON.parse(await readFile(host.note, 'utf8'));
    assert.throws(
      () => process.kill(owned.pid, 0),
      (error) => error.code === 'ESRCH',
    );
  },
);
test(
  'output overflow with denied TERM is contained until KILL and confirmed exit',
  { timeout: 5000 },
  async (t) => {
    const host = await settlementHost(t, { overflow: true });
    await assert.rejects(
      runAgentProcess(
        {},
        {},
        {
          ...host,
          timeoutMs: 2000,
          graceMs: 20,
          settlementMs: 1000,
          kill: (pid, signal) => {
            if (signal === 'SIGTERM')
              throw Object.assign(new Error('Denied TERM'), { code: 'EPERM' });
            return process.kill(pid, signal);
          },
        },
      ),
      AgentCompletionError,
    );
  },
);
test(
  'OS probe uncertainty propagates through the graph adapter and repository without terminal write or capacity release',
  { timeout: 5000 },
  async (t) => {
    const host = await settlementHost(t);
    const x = await setup(t, {
      call: () =>
        runAgentProcess(
          {},
          {},
          {
            ...host,
            timeoutMs: 1000,
            graceMs: 20,
            settlementMs: 60,
            kill: (pid, signal) => {
              if (signal === 0)
                throw Object.assign(new Error('Private EPERM details'), { code: 'EPERM' });
              return process.kill(pid, signal);
            },
          },
        ),
    });
    await assert.rejects(x.runs.submit(x.request, scope), ExecutionSettlementError);
    assert.equal(x.calls, 1);
    assert.equal(x.runs.active, 1);
    assert.equal(x.runs.bindings.size, 1);
    const runId = [...x.runs.bindings.values()][0],
      record = await x.runs.read(runId);
    assert.equal(record.status, 'running');
    assert.deepEqual(record.nodeResults, []);
    assert.equal(record.error, undefined);
    assert(!JSON.stringify(record).includes('Private EPERM details'));
    await assert.rejects(
      x.runs.submit(x.request, scope),
      (error) => error.code === 'submission-pending' && error.runId === runId,
    );
    await assert.rejects(
      x.runs.submit({ ...x.request, submissionId: randomUUID() }, scope),
      (error) => error.code === 'execution-capacity',
    );
    assert.equal(x.calls, 1);
  },
);
