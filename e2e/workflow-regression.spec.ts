import { test, expect } from './fixtures';
import type { Page, TestInfo } from '@playwright/test';
import fixtures from '../fixtures/ch12-runs.json';
import { workflowRunSchema } from '../src/app/workflow-editor/runs/workflow-run.schema';
import { workflowLibrarySchema } from '../src/app/workflow-editor/persistence/workflow-library.schema';
import type { SavedWorkflow } from '../src/app/workflow-editor/persistence/saved-workflow.schema';
type Server = { url: string; operator: string; workspace: string };
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const auth = (server: Server) => ({ Authorization: 'Bearer ' + server.operator });
async function library(page: Page, server: Server) {
  const reply = await page.request.get(server.url + '/api/workflow-library', {
    headers: auth(server),
  });
  expect(reply.status()).toBe(200);
  return workflowLibrarySchema.parse(await reply.json());
}
async function verify(page: Page, server: Server) {
  await page.goto(server.url + '/workspace-access');
  await page.getByLabel('Workspace credential', { exact: true }).fill(server.operator);
  await expect(button(page, 'Verify access')).toBeEnabled();
  await button(page, 'Verify access').click();
  await expect(page.getByText('Library loaded.', { exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Workspace access' })).toContainText(
    'local-operator',
  );
}
async function seed(page: Page, server: Server) {
  const initial = workflowRunSchema.parse(fixtures.initial);
  for (const persona of initial.snapshot.personas) {
    const reply = await page.request.put(server.url + '/api/personas/' + persona.id, {
      headers: auth(server),
      data: persona,
    });
    expect(reply.status()).toBe(200);
  }
  const reply = await page.request.put(server.url + '/api/workflows/product-plan', {
    headers: auth(server),
    data: initial.snapshot.workflow.draft,
  });
  expect(reply.status()).toBe(200);
  const saved = (await library(page, server)).workflows[0];
  await verify(page, server);
  await page.locator(`[data-workflow-id="${saved.draft.id}"]`).click();
  await expect(page.locator('[data-node-id]')).toHaveCount(6);
  return saved;
}
async function createGraph(page: Page, server: Server) {
  await verify(page, server);
  expect(await library(page, server)).toEqual({ personas: [], workflows: [] });
  for (const name of ['Analyst', 'Reviewer']) {
    await button(page, 'New Persona').click();
    for (const [field, value] of Object.entries({
      name,
      role: name,
      instructions: `${name}: prepare and review a product plan.`,
      provider: 'educational',
      model: 'educational-v1',
    }))
      await page.locator('#persona-' + field).fill(value);
    await button(page, 'Save Persona').click();
    await expect(page.locator('app-persona-form')).toHaveCount(0);
  }
  await expect(page.locator('[data-persona-id]')).toHaveCount(2);
  await button(page, 'Create Workflow').click();
  await page.locator('#workflow-name').fill('Product plan');
  await page.locator('#workflow-name').press('Enter');
  const ids: Record<string, string> = {};
  const nodes: {
    key: string;
    kind: string;
    label: string;
    operation?: string;
    persona?: string;
  }[] = [
    { key: 'input', kind: 'input', label: 'Idea' },
    { key: 'plan', kind: 'agent', label: 'Analyst', operation: 'plan', persona: 'Analyst' },
    { key: 'review', kind: 'agent', label: 'Reviewer', operation: 'review', persona: 'Reviewer' },
    { key: 'condition', kind: 'condition', label: 'Review decision' },
    { key: 'approved', kind: 'output', label: 'Approved plan' },
    { key: 'revision', kind: 'output', label: 'Needs revision' },
  ];
  for (const node of nodes) {
    await button(page, 'Add ' + node.kind).click();
    const selected = page.locator('[data-node-id][aria-pressed="true"]');
    await expect(selected).toHaveCount(1);
    await expect
      .poll(async () => {
        const id = await selected.getAttribute('data-node-id');
        return !!id && !Object.values(ids).includes(id);
      })
      .toBe(true);
    const id = await selected.getAttribute('data-node-id');
    expect(id).toBeTruthy();
    ids[node.key] = id!;
    await page.locator('#node-label').fill(node.label);
    if (node.operation) {
      await page.locator('#node-operation').selectOption(node.operation);
      await page.locator('#node-persona').selectOption({ label: node.persona! });
    }
    await button(page, 'Apply Node Settings').click();
    await expect(selected.locator('strong')).toHaveText(node.label);
  }
  for (const [from, output, to, input] of [
    ['input', 'idea', 'plan', 'idea'],
    ['plan', 'plan', 'review', 'plan'],
    ['review', 'review', 'condition', 'review'],
    ['condition', 'approved', 'approved', 'review'],
    ['condition', 'revision', 'revision', 'review'],
  ]) {
    await page.locator('#source-port').selectOption(ids[from] + ':' + output);
    await page.locator('#target-port').selectOption(ids[to] + ':' + input);
    await button(page, 'Connect Ports').click();
  }
  await expect(page.getByLabel('Draft findings').locator('li')).toHaveCount(0);
  await expect(page.locator('.connection-list li')).toHaveCount(5);
  await button(page, 'Save Workflow').click();
  await expect(page.getByText('Workflow saved.', { exact: true })).toBeVisible();
  const saved = (await library(page, server)).workflows[0];
  expect(saved.draft.nodes.map((node) => node.id).sort()).toEqual(Object.values(ids).sort());
  return saved;
}
async function run(
  page: Page,
  server: Server,
  saved: SavedWorkflow,
  idea: string,
  status: 'completed' | 'failed',
) {
  await page.locator('#run-idea').fill(idea);
  await expect(button(page, 'Run Saved Workflow')).toBeEnabled();
  await button(page, 'Run Saved Workflow').click();
  await expect(page.getByText(`Recorded run loaded: ${status}.`, { exact: true })).toBeVisible();
  const id = await page.locator('#run-id').inputValue();
  expect(id).toMatch(/^[0-9a-f-]{36}$/);
  const reply = await page.request.get(server.url + '/api/workflow-runs/' + id, {
    headers: auth(server),
  });
  expect(reply.status()).toBe(200);
  const record = workflowRunSchema.parse(await reply.json());
  expect(record.id).toBe(id);
  expect(record.status).toBe(status);
  expect(record.executor).toBe('educational-v1');
  expect(record.snapshot.workflow).toEqual(saved);
  expect(record.snapshot.idea).toBe(idea);
  const current = await library(page, server);
  expect(record.snapshot.personas).toEqual(expect.arrayContaining(current.personas));
  await expect(page.locator('.inspector')).toContainText(id);
  await expect(page.locator('.inspector')).toContainText(saved.revision);
  return record;
}
async function capture(page: Page, info: TestInfo, name: string, selector: string) {
  const file = info.outputPath(name + '.png');
  await page.locator(selector).screenshot({ path: file });
  await info.attach(name, { path: file, contentType: 'image/png' });
}
async function note(info: TestInfo, body: object) {
  await info.attach('acceptance-observation', {
    body: JSON.stringify(body, null, 2),
    contentType: 'application/json',
  });
}
for (const branch of ['approved', 'revision'] as const) {
  test(branch + '-saved-result', async ({ page, server }, info) => {
    const saved =
      branch === 'approved' ? await createGraph(page, server) : await seed(page, server);
    const steps =
      branch === 'approved'
        ? ['Draft release notes', 'Review acceptance criteria']
        : ['Draft release notes'];
    const record = await run(page, server, saved, steps.join('; '), 'completed');
    const condition = saved.draft.nodes.find((node) => node.kind === 'condition')!;
    expect(record.nodeResults.find((node) => node.nodeId === condition.id)?.selectedOutput).toBe(
      branch,
    );
    const activeEdge = saved.draft.connections.find(
      (edge) => edge.sourceNodeId === condition.id && edge.sourcePort === branch,
    )!;
    const inactiveEdge = saved.draft.connections.find(
      (edge) => edge.sourceNodeId === condition.id && edge.sourcePort !== branch,
    )!;
    const expected = {
      review: {
        approved: branch === 'approved',
        feedback:
          branch === 'approved'
            ? 'Approved by educational checklist.'
            : 'Add at least two steps of ten characters each.',
        plan: { steps },
      },
    };
    expect(
      record.nodeResults.find((node) => node.nodeId === activeEdge.targetNodeId),
    ).toMatchObject({ status: 'completed', output: expected });
    const skipped = record.nodeResults.find((node) => node.nodeId === inactiveEdge.targetNodeId)!;
    expect(skipped.status).toBe('skipped');
    expect(skipped.reason).toBe('branch-not-selected');
    expect(Object.hasOwn(skipped, 'output')).toBe(false);
    await page.locator('#run-step').selectOption(condition.id);
    await expect(page.locator('.inspector')).toContainText('Selected output: ' + branch);
    await page.locator('#run-step').selectOption(inactiveEdge.targetNodeId);
    await expect(page.locator('.inspector h3')).toContainText('skipped');
    await page.locator('#run-step').selectOption(activeEdge.targetNodeId);
    const displayed = page.locator('.inspector pre').last();
    await expect(displayed).toContainText('"approved": ' + (branch === 'approved'));
    expect(JSON.parse(await displayed.innerText())).toEqual(expected);
    if (branch === 'approved') await capture(page, info, 'approved-result', '.inspector');
    await note(info, {
      scenario: info.title,
      setup: branch === 'approved' ? 'ui-created' : 'api-seeded',
      runId: record.id,
      revision: saved.revision,
      branch,
      expected,
      browser: page.context().browser()?.version(),
    });
  });
}
test('recorded-node-failure', async ({ page, server }, info) => {
  const saved = await seed(page, server);
  const record = await run(page, server, saved, '; ;', 'failed');
  const plan = saved.draft.nodes.find((node) => node.operation === 'plan')!;
  const failed = record.nodeResults.find((node) => node.nodeId === plan.id)!;
  expect(failed.status).toBe('failed');
  expect(Object.hasOwn(failed, 'output')).toBe(false);
  expect(record.error).toMatchObject({ code: 'execution-failed', nodeId: plan.id });
  const downstream = record.nodeResults.filter(
    (node) =>
      ![plan.id, saved.draft.nodes.find((node) => node.kind === 'input')!.id].includes(node.nodeId),
  );
  expect(downstream).toHaveLength(4);
  expect(
    downstream.every(
      (node) =>
        node.status === 'skipped' &&
        node.reason === 'execution-stopped' &&
        !Object.hasOwn(node, 'output'),
    ),
  ).toBe(true);
  await page.locator('#run-step').selectOption(plan.id);
  await expect(page.locator('.inspector h3')).toContainText('failed');
  await expect(page.locator('.inspector')).toContainText('execution-failed');
  await expect(page.locator('.inspector h4', { hasText: 'Output' })).toHaveCount(0);
  await expect(page.locator('.inspector')).not.toContainText('provider-failure');
  await expect(page.locator('[data-feedback-category]')).toHaveCount(0);
  await capture(page, info, 'failed-run', '.inspector');
  await note(info, {
    scenario: info.title,
    setup: 'api-seeded',
    runId: record.id,
    failedNode: plan.id,
    error: record.error,
  });
});
test('invalid-connection-preserves-draft', async ({ page, server }, info) => {
  const saved = await seed(page, server);
  const requests: string[] = [];
  page.on('request', (request) => {
    if (['POST', 'PUT'].includes(request.method()))
      requests.push(request.method() + ' ' + new URL(request.url()).pathname);
  });
  const graph = () =>
    page.locator('[data-node-id], [data-connection-id]').evaluateAll((nodes) =>
      nodes.map((node) => ({
        node: node.getAttribute('data-node-id'),
        connection: node.getAttribute('data-connection-id'),
        text: node.textContent,
      })),
    );
  const before = await graph();
  const source = saved.draft.nodes.find((node) => node.kind === 'input')!;
  const target = saved.draft.nodes.find((node) => node.operation === 'review')!;
  await page.locator('#source-port').selectOption(source.id + ':idea');
  await page.locator('#target-port').selectOption(target.id + ':plan');
  await button(page, 'Connect Ports').click();
  await expect(page.getByRole('alert')).toContainText('Incompatible ports');
  expect(await graph()).toEqual(before);
  expect((await library(page, server)).workflows[0]).toEqual(saved);
  expect(requests).toEqual([]);
  expect(
    await page.evaluate(() =>
      Object.keys(localStorage).filter((key) => key.startsWith('flowdesk.workflow-draft')),
    ),
  ).toEqual([]);
  await note(info, {
    scenario: info.title,
    setup: 'api-seeded',
    unchangedNodes: 6,
    unchangedConnections: 5,
    writes: requests,
  });
});
test('invalid-persona-preserves-library', async ({ page, server }, info) => {
  await verify(page, server);
  await button(page, 'New Persona').click();
  const values = {
    name: 'Retained Analyst',
    role: '   ',
    instructions: 'Keep the entered instructions.',
    provider: 'educational',
    model: 'educational-v1',
  };
  for (const [key, value] of Object.entries(values))
    await page.locator('#persona-' + key).fill(value);
  const writes: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'PUT') writes.push(new URL(request.url()).pathname);
  });
  await button(page, 'Save Persona').click();
  await expect(page.locator('#role-error')).toContainText('nonblank');
  for (const [key, value] of Object.entries(values))
    await expect(page.locator('#persona-' + key)).toHaveValue(value);
  await expect(page.locator('app-persona-form')).toBeVisible();
  expect(writes).toEqual([]);
  expect((await library(page, server)).personas).toEqual([]);
  await note(info, {
    scenario: info.title,
    setup: 'empty-ui-form',
    writes,
    retainedFields: Object.keys(values),
  });
});
test('restore-scoped-applied-draft', async ({ page, server }, info) => {
  const saved = await seed(page, server);
  const reviewer = saved.draft.nodes.find((node) => node.operation === 'review')!;
  await page.locator(`[data-node-id="${reviewer.id}"]`).click();
  await page.locator('#node-label').fill('Applied Reviewer');
  await button(page, 'Apply Node Settings').click();
  await expect(page.locator(`[data-node-id="${reviewer.id}"] strong`)).toHaveText(
    'Applied Reviewer',
  );
  const key = `flowdesk.workflow-draft.v2:${server.workspace}:local-operator`;
  const protectedRecord = await page.evaluate((key) => localStorage.getItem(key), key);
  expect(protectedRecord).not.toBeNull();
  await page.locator('#node-label').fill('Unapplied text must not return');
  const writes: string[] = [];
  page.on('request', (request) => {
    if (['PUT', 'POST'].includes(request.method()))
      writes.push(request.method() + ' ' + new URL(request.url()).pathname);
  });
  await page.reload();
  await verify(page, server);
  await expect(button(page, 'Restore local draft')).toBeVisible();
  expect(await page.evaluate((key) => localStorage.getItem(key), key)).toBe(protectedRecord);
  await button(page, 'Restore local draft').click();
  await expect(page.locator('#node-label')).toHaveValue('Applied Reviewer');
  await expect(page.locator(`[data-node-id="${reviewer.id}"]`)).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  expect(
    await page
      .locator('[data-node-id]')
      .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-node-id'))),
  ).toEqual(saved.draft.nodes.map((node) => node.id));
  expect(
    await page
      .locator('[data-connection-id]')
      .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-connection-id'))),
  ).toEqual(saved.draft.connections.map((edge) => edge.id));
  await expect(page.locator('.canvas')).toContainText('Unsaved workflow changes.');
  await expect(page.locator('.canvas')).not.toContainText('Saved ID:');
  await expect(button(page, 'Undo')).toBeDisabled();
  await expect(button(page, 'Redo')).toBeDisabled();
  await page.locator('#run-idea').fill('Draft release notes; Review acceptance criteria');
  await expect(button(page, 'Run Saved Workflow')).toBeDisabled();
  expect(writes).toEqual([]);
  expect((await library(page, server)).workflows[0]).toEqual(saved);
  await expect(button(page, 'Save Workflow')).toBeEnabled();
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  const regions = await Promise.all([
    page.locator('.recovery-panel').boundingBox(),
    page.locator('#node-label').boundingBox(),
    button(page, 'Undo').boundingBox(),
    page.locator(`[data-node-id="${reviewer.id}"]`).boundingBox(),
  ]);
  expect(regions.every((box) => box !== null)).toBe(true);
  const boxes = regions.filter((box): box is NonNullable<typeof box> => box !== null);
  const x = Math.min(...boxes.map((box) => box.x));
  const y = Math.min(...boxes.map((box) => box.y));
  const right = Math.max(...boxes.map((box) => box.x + box.width));
  const bottom = Math.max(...boxes.map((box) => box.y + box.height));
  const screenshot = info.outputPath('restored-draft.png');
  await page.screenshot({ path: screenshot, clip: { x, y, width: right - x, height: bottom - y } });
  await info.attach('restored-draft', { path: screenshot, contentType: 'image/png' });
  await note(info, {
    scenario: info.title,
    setup: 'api-seeded-then-ui-edited',
    workspace: server.workspace,
    reviewer: reviewer.id,
    appliedLabel: 'Applied Reviewer',
    automaticWrites: writes,
  });
});
