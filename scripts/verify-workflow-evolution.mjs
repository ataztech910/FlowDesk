// Built Angular UI and test-owned local API/storage. No workflow execution.
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { once } from 'node:events';
import { randomBytes, createHash } from 'node:crypto';
import { chromium, expect } from '@playwright/test';
import { Repository } from '../server/repository.mjs';
import { RunRepository } from '../server/run-repository.mjs';
import { runtimeFromEnvironment } from '../server/runtime-configuration.mjs';
import { createApi } from '../server/server.mjs';
import { workspaceAccessFromEnvironment } from '../server/access.mjs';
import { draftSchema as oldDraftSchema } from '../fixtures/ch19-old-contracts.mjs';
import { workflowRunSchema } from '../server/run-contracts.mjs';
import { createDesktopHost } from './serve-desktop.mjs';
import { captureBrowserBuild, loadAngularDelivery } from './angular-delivery.mjs';
import {
  captureVerificationSources,
  confirmVerificationSources,
} from './ci-specification-gate.mjs';

const root = process.cwd(),
  output = resolve('ci-artifacts/workflow-evolution');
await mkdir(output, { recursive: true });
await rm(join(output, 'summary.json'), { force: true });
const operator = randomBytes(32).toString('base64url');
const reader = randomBytes(32).toString('base64url');
const sources = await captureVerificationSources(root),
  build = await captureBrowserBuild(root),
  target = await loadAngularDelivery(root);
const temporary = await mkdtemp(join(tmpdir(), 'flowdesk-description-browser-'));
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const repository = new Repository(join(temporary, 'data'));
const runs = new RunRepository(repository, {
  runtime: runtimeFromEnvironment({ FLOWDESK_EXECUTOR: 'educational-v1' }),
});
await runs.recover();
const api = createApi(
  repository,
  runs,
  workspaceAccessFromEnvironment({
    FLOWDESK_WORKSPACE_ID: 'description-check',
    FLOWDESK_OPERATOR_KEY: operator,
    FLOWDESK_READER_KEY: reader,
  }),
);
const requests = [],
  errors = [];
let phase = 'setup',
  host,
  context,
  acceptDialogs = true;
api.on('request', (req) => requests.push({ phase, method: req.method, path: req.url }));
const result = {
  status: 'running',
  checks: [],
  screenshots: [],
  scope:
    'Actual built Angular application with isolated API/library and browser profile; old-shape fixtures, no cross-version deployment or model execution',
};
const button = (page, name) => page.getByRole('button', { name, exact: true });
const close = async (server) => {
  if (server?.listening) {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
};
const launch = async () => {
  const context = await chromium.launchPersistentContext(join(temporary, 'browser'), {
    headless: true,
    viewport: { width: 1440, height: 1000 },
    deviceScaleFactor: 2,
  });
  const configure = (page) => {
    page.on('dialog', (d) => (acceptDialogs ? d.accept() : d.dismiss()));
    page.on('pageerror', (e) => errors.push(e.message));
  };
  context.on('page', configure);
  context.pages().forEach(configure);
  return context;
};
async function auditAccessibility(page, state) {
  const tool = process.env.FLOWDESK_AXE_SCRIPT;
  if (!tool) return;
  await page.addScriptTag({ path: tool });
  const findings = await page.evaluate(async () => {
    const result = await axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'best-practice'] },
    });
    return {
      version: axe.version,
      violations: result.violations.map((v) => ({
        id: v.id,
        impact: v.impact,
        nodes: v.nodes.map((n) => n.target),
      })),
    };
  });
  result.accessibility ??= [];
  result.accessibility.push({
    state,
    ...findings,
    toolSha256: hash(await readFile(tool)),
    scope:
      'Supplementary author-selected local axe inspection; tool is not an application runtime dependency',
  });
  assert.deepEqual(findings.violations, [], 'Accessibility violations in ' + state);
}
async function screenshot(page, name, condition) {
  await page.screenshot({ path: join(output, name) });
  result.screenshots.push({
    file: name,
    condition,
    sha256: hash(await readFile(join(output, name))),
    kind: 'Native unchanged Angular DOM; no reconstruction',
  });
  await auditAccessibility(page, name);
}
try {
  const fixtures = JSON.parse(await readFile('fixtures/ch12-runs.json', 'utf8'));
  for (const persona of fixtures.initial.snapshot.personas) await repository.savePersona(persona);
  const original = await repository.saveWorkflow(fixtures.initial.snapshot.workflow.draft);
  const originalBytes = await readFile(join(temporary, 'data/library.json'), 'utf8');
  api.listen(0, '127.0.0.1');
  await once(api, 'listening');
  host = createDesktopHost({
    directory: resolve('dist/flowdesk/browser'),
    apiOrigin: `http://127.0.0.1:${api.address().port}`,
  });
  host.listen(0, '127.0.0.1');
  await once(host, 'listening');
  const origin = `http://127.0.0.1:${host.address().port}`;
  context = await launch();
  let page = context.pages()[0];
  await page.goto(origin + '/workspace-access');
  await page.getByLabel('Workspace credential', { exact: true }).fill(operator);
  await button(page, 'Verify access').click();
  await page.locator('[data-workflow-id="product-plan"]').click();
  await expect(page.locator('#workflow-description')).toHaveValue('');
  assert.equal(await readFile(join(temporary, 'data/library.json'), 'utf8'), originalBytes);
  await button(page, 'Make available locally').click();
  await expect(
    page.getByText('Desktop copy available to this browser profile.', { exact: true }),
  ).toBeVisible();
  const key = 'flowdesk.desktop-draft.v1:description-check:local-operator';
  let oldRaw = await page.evaluate((key) => localStorage.getItem(key), key);
  assert(oldRaw);
  assert(!Object.hasOwn(JSON.parse(oldRaw).frame.draft, 'description'));
  await button(page, 'Lock workspace').click();
  // Lock may synchronize an opted-in copy. Capture after that explicit action,
  // immediately before the read-only local open whose bytes are compared.
  oldRaw = await page.evaluate((key) => localStorage.getItem(key), key);
  await page.getByRole('link', { name: 'Open local drafts', exact: true }).click();
  phase = 'old-local-read';
  await button(page, 'Open local copy').click();
  await expect(page.locator('#local-description')).toHaveValue('');
  assert.equal(await page.evaluate((key) => localStorage.getItem(key), key), oldRaw);
  result.checks.push('old-reads-without-rewrite');

  phase = 'local-edit';
  const localValue = 'Document the planning purpose.\nKeep applied work recoverable.';
  await page.locator('#local-description').fill('  ' + localValue + '  ');
  await button(page, 'Apply description').click();
  await expect(page.locator('#local-description')).toHaveValue(localValue);
  await button(page, 'Undo').click();
  await expect(page.locator('#local-description')).toHaveValue('');
  await button(page, 'Redo').click();
  await expect(page.locator('#local-description')).toHaveValue(localValue);
  const beforeRestart = await page.evaluate((key) => localStorage.getItem(key), key);
  const localRecord = JSON.parse(beforeRestart);
  assert.equal(localRecord.frame.draft.description, localValue);
  assert(!Object.hasOwn(localRecord.rememberedSaved.draft, 'description'));
  await context.close();
  context = undefined;
  phase = 'profile-restart';
  context = await launch();
  page = context.pages()[0];
  await page.goto(origin + '/local-drafts');
  await button(page, 'Open local copy').click();
  await expect(page.locator('#local-description')).toHaveValue(localValue);
  assert.equal(await page.evaluate((key) => localStorage.getItem(key), key), beforeRestart);
  await page.locator('#local-description').scrollIntoViewIfNeeded();
  await screenshot(
    page,
    'description-restored.png',
    'Fresh browser process, same owned profile, local copy reopened; network online and test host/API running',
  );
  assert.equal(
    requests.filter((r) => ['old-local-read', 'local-edit', 'profile-restart'].includes(r.phase))
      .length,
    0,
  );
  phase = 'verified-handoff';
  await page.getByLabel('Workspace credential', { exact: true }).fill(operator);
  await button(page, 'Verify and compare').click();
  await button(page, 'Continue in verified editor').click();
  await expect(page.locator('#workflow-description')).toHaveValue(localValue);
  assert(requests.filter((r) => r.phase === 'verified-handoff').every((r) => r.method === 'GET'));
  result.checks.push('desktop-restart-and-handoff');

  phase = 'verified-edit';
  const applied = 'Describe intent before changing code.\nPreserve existing workflow data.';
  await page.locator('#workflow-description').fill('  ' + applied + '  ');
  await button(page, 'Apply description').click();
  await expect(page.locator('#workflow-description')).toHaveValue(applied);
  await button(page, 'Undo').click();
  await expect(page.locator('#workflow-description')).toHaveValue(localValue);
  await button(page, 'Redo').click();
  await expect(page.locator('#workflow-description')).toHaveValue(applied);
  await page.locator('#workflow-description').fill(' ');
  await button(page, 'Apply description').click();
  await expect(page.locator('#workflow-description')).toHaveValue('');
  const cleared = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), key);
  assert(!Object.hasOwn(cleared.frame.draft, 'description'));
  await button(page, 'Undo').click();
  await expect(page.locator('#workflow-description')).toHaveValue(applied);
  await page.locator('#workflow-description').fill('x'.repeat(1001));
  await button(page, 'Apply description').click();
  await expect(page.getByRole('alert').filter({ hasText: 'at most 1000' })).toBeVisible();
  await expect(page.locator('#workflow-description')).toHaveValue('x'.repeat(1001));
  assert.equal(
    (await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), key)).frame.draft
      .description,
    applied,
  );
  await page.locator('#workflow-description').fill(applied);
  await button(page, 'Apply description').click();
  await page.locator('#workflow-description').fill('Keep this unapplied input');
  acceptDialogs = false;
  await button(page, 'Lock workspace').click();
  await expect(page.locator('#workflow-description')).toHaveValue('Keep this unapplied input');
  acceptDialogs = true;
  await page.locator('#workflow-description').fill(applied);
  await button(page, 'Apply description').click();
  await page.locator('#workflow-description').scrollIntoViewIfNeeded();
  await screenshot(
    page,
    'description-applied.png',
    'Verified editor after explicit Apply; description-only history and clear/undo checked; server Save not yet performed',
  );
  result.checks.push('description-apply-history-validation');

  phase = 'explicit-save';
  await button(page, 'Save Workflow').click();
  await expect(page.getByText('Workflow saved.', { exact: true })).toBeVisible();
  const library = await repository.read(),
    saved = library.workflows.find((w) => w.draft.id === 'product-plan');
  assert.equal(saved.draft.description, applied);
  assert.notEqual(saved.revision, original.revision);
  assert.equal(requests.filter((r) => r.method === 'PUT').length, 1);
  result.checks.push('explicit-save-roundtrip');

  phase = 'invalid-record';
  await button(page, 'Lock workspace').click();
  await page.getByRole('link', { name: 'Open local drafts', exact: true }).click();
  const invalidKey = 'flowdesk.desktop-draft.v1:unsupported:local-operator';
  const invalid = JSON.stringify(
    { ...localRecord, workspaceId: 'unsupported', formatVersion: 'desktop-future' },
    null,
    2,
  );
  await page.evaluate(({ key, raw }) => localStorage.setItem(key, raw), {
    key: invalidKey,
    raw: invalid,
  });
  await button(page, 'Refresh local copies').click();
  await button(page, 'Inspect local copy').click();
  await expect(page.getByRole('alert')).toContainText('invalid format, graph or scope');
  assert.equal(await page.evaluate((key) => localStorage.getItem(key), invalidKey), invalid);
  await screenshot(
    page,
    'description-unsupported.png',
    'Controlled future-format desktop record rejected in native Angular UI; exact original bytes retained',
  );
  result.checks.push('invalid-record-preservation');

  const frozenInput = structuredClone(fixtures.initial.snapshot.workflow.draft),
    raw = JSON.stringify(frozenInput);
  assert(oldDraftSchema.safeParse(frozenInput).success);
  assert(!oldDraftSchema.safeParse({ ...frozenInput, description: applied }).success);
  assert.equal(JSON.stringify(frozenInput), raw);
  const historical = structuredClone(fixtures.approved),
    historicalRaw = JSON.stringify(historical);
  assert(
    !Object.hasOwn(workflowRunSchema.parse(historical).snapshot.workflow.draft, 'description'),
  );
  assert.equal(JSON.stringify(historical), historicalRaw);
  historical.snapshot.workflow.draft.description = applied;
  assert.equal(workflowRunSchema.parse(historical).snapshot.workflow.draft.description, applied);
  result.checks.push('frozen-old-reader-and-historical-runs');
  const retained = await page.evaluate(() => JSON.stringify(localStorage));
  assert(!retained.includes(operator) && !retained.includes(reader));
  assert.equal(requests.filter((r) => r.method === 'POST').length, 0);
  assert.deepEqual(errors, []);
  await confirmVerificationSources(root, sources);
  assert.equal((await captureBrowserBuild(root)).digest, build.digest);
  Object.assign(result, {
    status: 'passed',
    origin,
    browser: context.browser()?.version(),
    sourceManifestSha256: hash(JSON.stringify(sources)),
    buildDigest: build.digest,
    targetDigest: target.targetDigest,
    requests,
    pageErrors: errors,
    profileRestarted: true,
    oldLibraryBytesUnchangedOnRead: true,
    oldDesktopBytesUnchangedOnOpen: true,
    invalidRecordBytesRetained: true,
    frozenOldSchemaSha256: hash(await readFile('fixtures/ch19-old-contracts.mjs')),
    historicalRunReadWithoutExecution: true,
    appliedDescription: applied,
    restoredLocalDescription: localValue,
    savedRevision: saved.revision,
    originalRevision: original.revision,
    runPostCount: 0,
    modelCalls: 0,
  });
} catch (error) {
  result.status = 'failed';
  result.error = error.stack;
  process.exitCode = 1;
} finally {
  if (context) await context.close();
  await close(host);
  await close(api);
  await rm(temporary, { recursive: true, force: true });
  result.ownedResourcesClosed = true;
  result.temporaryProfileAndDataRemoved = true;
  await writeFile(join(output, 'summary.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(
    JSON.stringify({ status: result.status, checks: result.checks, error: result.error }),
  );
}
