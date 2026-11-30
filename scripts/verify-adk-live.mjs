// Explicit opt-in real-provider observation. Not invoked by required deterministic CI.
import { mkdtemp, rm, mkdir, writeFile, readFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { once } from 'node:events';
import { randomBytes, randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import { Repository } from '../server/repository.mjs';
import { RunRepository } from '../server/run-repository.mjs';
import { createApi } from '../server/server.mjs';
import { workspaceAccessFromEnvironment } from '../server/access.mjs';
import { workflowRunSchema } from '../server/run-contracts.mjs';
if (
  process.env.FLOWDESK_ADK_LIVE !== '1' ||
  process.env.FLOWDESK_EXECUTOR !== 'adk-kitana-claude-v1'
)
  throw Error('Explicit FLOWDESK_ADK_LIVE=1 and Claude executor selection are required.');
const output = process.env.FLOWDESK_ADK_EVIDENCE_DIR
  ? resolve(process.env.FLOWDESK_ADK_EVIDENCE_DIR)
  : undefined;
if (output) {
  await mkdir(output, { recursive: true });
  if ((await readdir(output)).length) throw Error('Use an empty evidence directory.');
}
const directory = await mkdtemp(join(tmpdir(), 'flowdesk-live-adk-')),
  operator = randomBytes(32).toString('base64url');
const access = workspaceAccessFromEnvironment({
  FLOWDESK_WORKSPACE_ID: 'live-verification',
  FLOWDESK_OPERATOR_KEY: operator,
  FLOWDESK_READER_KEY: randomBytes(32).toString('base64url'),
});
const library = new Repository(directory),
  runs = new RunRepository(library),
  api = createApi(library, runs, access);
let record;
const started = new Date().toISOString();
try {
  await runs.recover();
  api.listen(0, '127.0.0.1');
  await once(api, 'listening');
  const base = `http://127.0.0.1:${api.address().port}`;
  const request = async (path, method = 'GET', body) => {
    const response = await fetch(base + path, {
      method,
      headers: {
        Authorization: 'Bearer ' + operator,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(135000),
    });
    const value = await response.json();
    assert(response.ok, `API ${response.status}: ${value.code ?? 'unconfirmed'}`);
    return value;
  };
  const fixture = JSON.parse(
    await readFile(new URL('../fixtures/ch12-runs.json', import.meta.url), 'utf8'),
  ).initial;
  for (const persona of fixture.snapshot.personas) {
    persona.modelProfile = { provider: 'claude', model: 'sonnet' };
    persona.instructions =
      persona.id ===
      fixture.snapshot.workflow.draft.nodes.find((n) => n.operation === 'plan').personaId
        ? 'Produce a practical two-step release checklist plan. Return only the required JSON object.'
        : 'Assess whether the supplied plan is useful, preserve it exactly, and return only the required JSON review object.';
    await request('/api/personas/' + encodeURIComponent(persona.id), 'PUT', persona);
  }
  const workflow = await request(
    '/api/workflows/' + encodeURIComponent(fixture.snapshot.workflow.draft.id),
    'PUT',
    fixture.snapshot.workflow.draft,
  );
  const input = {
    submissionId: randomUUID(),
    workflowId: workflow.draft.id,
    workflowRevision: workflow.revision,
    idea: 'Build a desktop application for reviewing release checklists.',
  };
  const receipt = await request('/api/workflow-runs', 'POST', input);
  record = workflowRunSchema.parse(await request('/api/workflow-runs/' + receipt.runId));
  if (output) {
    await writeFile(join(output, 'record.json'), JSON.stringify(record, null, 2) + '\n');
    await writeFile(
      join(output, 'library.json'),
      JSON.stringify(await library.read(), null, 2) + '\n',
    );
  }
  assert.equal(record.executor, 'adk-kitana-claude-v1');
  assert.equal(record.snapshot.workflow.revision, input.workflowRevision);
  assert.equal(record.snapshot.idea, input.idea);
  assert.equal(record.status, 'completed');
  const agentResults = record.nodeResults.filter((n) =>
    record.snapshot.workflow.draft.nodes.some(
      (node) => node.id === n.nodeId && node.kind === 'agent',
    ),
  );
  assert.equal(agentResults.length, 2);
  assert(agentResults.every((n) => n.status === 'completed' && n.reportedModels.length));
  const replay = await request('/api/workflow-runs', 'POST', input);
  assert.deepEqual(replay, receipt);
  assert.equal(runs.active, 0);
  const summary = {
    startedAt: started,
    finishedAt: new Date().toISOString(),
    status: 'passed',
    scope:
      'Real Claude via production API; graph/personas seeded by authenticated setup, not created through UI',
    runId: record.id,
    executor: record.executor,
    runtime: record.runtime,
    agents: agentResults.map((n) => ({
      nodeId: n.nodeId,
      status: n.status,
      reportedModels: n.reportedModels,
    })),
    selectedBranch: record.nodeResults.find((n) => n.selectedOutput)?.selectedOutput,
    matchingReplayReturnedOriginal: true,
    localExecutionSettled: true,
    ollamaStarted: false,
  };
  if (output)
    await writeFile(join(output, 'summary.json'), JSON.stringify(summary, null, 2) + '\n');
  console.log(JSON.stringify(summary));
} catch (error) {
  if (output)
    await writeFile(
      join(output, 'failure.json'),
      JSON.stringify(
        { startedAt: started, status: 'failed', message: error.message, runId: record?.id },
        null,
        2,
      ) + '\n',
    );
  throw error;
} finally {
  api.closeAllConnections();
  await new Promise((resolve) => api.close(resolve));
  await rm(directory, { recursive: true, force: true });
}
