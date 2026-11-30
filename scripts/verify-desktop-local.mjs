// Real isolated educational API and production PWA; no workflow run submission.
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import { chromium, expect } from '@playwright/test';
import { Repository } from '../server/repository.mjs';
import { RunRepository } from '../server/run-repository.mjs';
import { runtimeFromEnvironment } from '../server/runtime-configuration.mjs';
import { createApi } from '../server/server.mjs';
import { workspaceAccessFromEnvironment } from '../server/access.mjs';
import { createDesktopHost } from './serve-desktop.mjs';
const output = resolve('ci-artifacts/desktop-local');
await mkdir(output, { recursive: true });
const temporary = await mkdtemp(join(tmpdir(), 'flowdesk-local-check-'));
const operator = randomBytes(32).toString('base64url'),
  reader = randomBytes(32).toString('base64url');
const repo = new Repository(join(temporary, 'data'));
const runs = new RunRepository(repo, {
  runtime: runtimeFromEnvironment({ FLOWDESK_EXECUTOR: 'educational-v1' }),
});
await runs.recover();
const api = createApi(
  repo,
  runs,
  workspaceAccessFromEnvironment({
    FLOWDESK_WORKSPACE_ID: 'desktop-check',
    FLOWDESK_OPERATOR_KEY: operator,
    FLOWDESK_READER_KEY: reader,
  }),
);
const requests = [];
let phase = 'setup';
api.on('request', (req) => requests.push({ phase, method: req.method, path: req.url }));
let host, context;
const close = async (server) => {
  if (server?.listening) {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
};
const result = {
  status: 'running',
  scope:
    'Real isolated educational API for setup/library/save; zero run POST and zero provider calls',
  checks: [],
};
const button = (page, name) => page.getByRole('button', { name, exact: true });
async function launch() {
  const ctx = await chromium.launchPersistentContext(join(temporary, 'browser'), {
    headless: true,
    viewport: { width: 1600, height: 1150 },
    deviceScaleFactor: 2,
  });
  ctx.on('page', (p) => p.on('dialog', (d) => d.accept()));
  for (const p of ctx.pages()) p.on('dialog', (d) => d.accept());
  return ctx;
}
try {
  api.listen(0, '127.0.0.1');
  await once(api, 'listening');
  host = createDesktopHost({
    directory: resolve('dist/flowdesk/browser'),
    apiOrigin: `http://127.0.0.1:${api.address().port}`,
  });
  host.listen(0, '127.0.0.1');
  await once(host, 'listening');
  const origin = `http://127.0.0.1:${host.address().port}`;
  const fixture = JSON.parse(await readFile('fixtures/ch12-runs.json', 'utf8')).initial;
  async function put(path, data) {
    const reply = await fetch(origin + path, {
      method: 'PUT',
      headers: { Authorization: 'Bearer ' + operator, 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    assert.equal(reply.status, 200);
    return reply.json();
  }
  for (const persona of fixture.snapshot.personas)
    await put('/api/personas/' + encodeURIComponent(persona.id), persona);
  const original = await put('/api/workflows/product-plan', fixture.snapshot.workflow.draft);
  context = await launch();
  let page = context.pages()[0];
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.goto(origin + '/workspace-access');
  await page.getByLabel('Workspace credential').fill(operator);
  await button(page, 'Verify access').click();
  await page.locator('[data-workflow-id="product-plan"]').click();
  await button(page, 'Make available locally').click();
  await expect(
    page.getByText('Desktop copy available to this browser profile.', { exact: true }),
  ).toBeVisible();
  const initialCopy = await page.evaluate(() =>
    Object.keys(localStorage)
      .filter((k) => k.startsWith('flowdesk.desktop-draft.v1:'))
      .map((k) => JSON.parse(localStorage.getItem(k))),
  );
  assert.equal(initialCopy.length, 1);
  assert.equal(initialCopy[0].rememberedSaved.revision, original.revision);
  await page.waitForFunction(
    async () => !!(await navigator.serviceWorker.getRegistration())?.active,
    undefined,
    { timeout: 45000 },
  );
  await button(page, 'Lock workspace').click();
  await page.getByRole('link', { name: 'Open local drafts' }).click();
  await button(page, 'Open local copy').click();
  await expect(page.getByRole('heading', { name: 'Local workflow graph' })).toBeVisible();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  result.checks.push('verified-operator-ui-opt-in');
  phase = 'offline';
  await context.setOffline(true);
  await page.getByLabel('Workflow name', { exact: true }).fill('Product plan / offline edit');
  await button(page, 'Apply name').click();
  await page.locator('[data-node-id="plan"]').click();
  await page.getByLabel('Node label', { exact: true }).fill('Analyst / local label');
  await button(page, 'Apply label').click();
  await expect(
    page.getByText('Applied edits confirmed in this browser.', { exact: false }),
  ).toBeVisible();
  result.checks.push('local-name-and-node-edit-without-api');
  await context.close();
  context = undefined;
  // A new browser process reuses only this test's own profile, service worker and local data.
  context = await launch();
  await context.setOffline(true);
  page = context.pages()[0];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.goto(origin + '/local-drafts');
  await button(page, 'Open local copy').click();
  await expect(page.getByLabel('Workflow name', { exact: true })).toHaveValue(
    'Product plan / offline edit',
  );
  await page.locator('[data-node-id="plan"]').click();
  await expect(page.getByLabel('Node label', { exact: true })).toHaveValue('Analyst / local label');
  await expect(page.getByText(/Persona reference:/)).toBeVisible();
  await page.screenshot({ path: join(output, 'offline-editor.png') });
  await page.screenshot({ path: join(output, 'offline-editor-full.png'), fullPage: true });
  assert.equal(requests.filter((r) => r.phase === 'offline').length, 0);
  result.checks.push('fresh-browser-process-restores-applied-frame');
  // Change the server definition during the disconnected editing interval.
  phase = 'setup-revision';
  const changed = await put('/api/workflows/product-plan', {
    ...fixture.snapshot.workflow.draft,
    name: 'Server changed while away',
  });
  assert.notEqual(changed.revision, original.revision);
  phase = 'reconnected-idle';
  await context.setOffline(false);
  const before = requests.length;
  await page.getByLabel('Workflow name', { exact: true }).fill('Product plan / offline edit');
  assert.equal(requests.length, before);
  phase = 'reader-rejection';
  await page.getByLabel('Workspace credential').fill(reader);
  await button(page, 'Verify and compare').click();
  await expect(page.getByRole('alert')).toContainText('Scope mismatch');
  assert.equal(
    requests.filter((r) => r.phase === 'reader-rejection' && r.path === '/api/workflow-library')
      .length,
    0,
  );
  result.checks.push('reader-scope-rejected-before-library');
  phase = 'reconciliation';
  await page.getByLabel('Workspace credential').fill(operator);
  await button(page, 'Verify and compare').click();
  await expect(
    page.getByText(/The saved revision changed or its provenance is missing/),
  ).toBeVisible();
  await page
    .locator('section[aria-labelledby="reconnect-heading"]')
    .screenshot({ path: join(output, 'revision-review.png') });
  assert(requests.filter((r) => r.phase === 'reconciliation').every((r) => r.method === 'GET'));
  result.checks.push('explicit-revision-review-without-save');
  phase = 'handoff';
  await button(page, 'Continue in verified editor').click();
  await expect(page.getByRole('heading', { name: 'Workflow editor', exact: true })).toBeVisible();
  await expect(page.locator('#workflow-name')).toHaveValue('Product plan / offline edit');
  await expect(page.locator('[data-node-id="plan"]')).toContainText('Analyst / local label');
  assert(requests.filter((r) => r.phase === 'handoff').every((r) => r.method === 'GET'));
  result.checks.push('verified-editor-handoff-preserves-local-frame');
  phase = 'explicit-save';
  await button(page, 'Save Workflow').click();
  await expect(page.getByText('Workflow saved.', { exact: true })).toBeVisible();
  const savedReply = await fetch(origin + '/api/workflow-library', {
    headers: { Authorization: 'Bearer ' + operator },
  });
  const library = await savedReply.json();
  assert.equal(library.workflows[0].draft.name, 'Product plan / offline edit');
  assert.equal(
    library.workflows[0].draft.nodes.find((n) => n.id === 'plan').label,
    'Analyst / local label',
  );
  const caches = await page.evaluate(async () =>
    Promise.all(
      (await window.caches.keys()).map(async (key) => ({
        key,
        urls: (await (await window.caches.open(key)).keys()).map((r) => new URL(r.url).pathname),
      })),
    ),
  );
  assert(!caches.flatMap((c) => c.urls).some((p) => p.startsWith('/api')));
  const retained = await page.evaluate(() => JSON.stringify(localStorage));
  assert(!retained.includes(operator) && !retained.includes(reader));
  assert.equal(requests.filter((r) => r.method === 'POST').length, 0);
  assert.deepEqual(pageErrors, []);
  result.checks.push('explicit-save-only-and-cache-credential-isolation');
  Object.assign(result, {
    status: 'passed',
    browser: context.browser()?.version() ?? 'persistent Chromium',
    origin,
    requests,
    cachedResources: caches,
    originalRevision: original.revision,
    changedRevision: changed.revision,
    savedRevision: library.workflows[0].revision,
    profileRestarted: true,
    networkCondition: 'Explicit browser offline emulation; actual machine network unchanged',
    setup:
      'Personas and initial graph seeded through API; opt-in, local editing, reconnection and save performed through native Angular UI',
    pageErrors,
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
  result.finishedAt = new Date().toISOString();
  await writeFile(join(output, 'summary.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(
    JSON.stringify({ status: result.status, checks: result.checks, error: result.error }),
  );
}
