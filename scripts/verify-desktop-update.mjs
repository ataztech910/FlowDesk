// Two real Angular SW shell versions; only index metadata differs, compiled code is identical.
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile, writeFile, mkdir, cp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, relative } from 'node:path';
import { once } from 'node:events';
import { randomBytes, createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { chromium, expect } from '@playwright/test';
import { Repository } from '../server/repository.mjs';
import { RunRepository } from '../server/run-repository.mjs';
import { runtimeFromEnvironment } from '../server/runtime-configuration.mjs';
import { createApi } from '../server/server.mjs';
import { workspaceAccessFromEnvironment } from '../server/access.mjs';
import { createDesktopHost } from './serve-desktop.mjs';
const output = resolve('ci-artifacts/desktop-update');
await mkdir(output, { recursive: true });
const temporary = await mkdtemp(join(tmpdir(), 'flowdesk-update-check-'));
const dist = resolve('dist/flowdesk/browser'),
  served = join(temporary, 'served');
const config = JSON.parse(await readFile('ngsw-config.json', 'utf8'));
const versions = {};
for (const name of ['A', 'B']) {
  const directory = join(temporary, name);
  await cp(dist, directory, { recursive: true });
  const index = await readFile(join(directory, 'index.html'), 'utf8');
  await writeFile(
    join(directory, 'index.html'),
    index.replace('</head>', `<meta name="flowdesk-test-release" content="${name}"></head>`),
  );
  const configPath = join(temporary, `config-${name}.json`);
  await writeFile(
    configPath,
    JSON.stringify({ ...config, appData: { verificationRelease: name } }),
  );
  execFileSync(process.execPath, [
    'node_modules/@angular/service-worker/ngsw-config.js',
    relative(process.cwd(), directory),
    relative(process.cwd(), configPath),
    '/',
  ]);
  const manifest = JSON.parse(await readFile(join(directory, 'ngsw.json'), 'utf8'));
  versions[name] = {
    directory,
    manifestHash: createHash('sha1').update(JSON.stringify(manifest)).digest('hex'),
    indexSha256: createHash('sha256')
      .update(await readFile(join(directory, 'index.html')))
      .digest('hex'),
  };
}
assert.notEqual(versions.A.manifestHash, versions.B.manifestHash);
const operator = randomBytes(32).toString('base64url');
const repository = new Repository(join(temporary, 'data'));
const runs = new RunRepository(repository, {
  runtime: runtimeFromEnvironment({ FLOWDESK_EXECUTOR: 'educational-v1' }),
});
await runs.recover();
const api = createApi(
  repository,
  runs,
  workspaceAccessFromEnvironment({
    FLOWDESK_WORKSPACE_ID: 'update-check',
    FLOWDESK_OPERATOR_KEY: operator,
    FLOWDESK_READER_KEY: randomBytes(32).toString('base64url'),
  }),
);
const requests = [];
let phase = 'setup';
api.on('request', (req) => requests.push({ phase, method: req.method, path: req.url }));
let host, browser, context;
const pageErrors = [];
const result = {
  status: 'running',
  scope:
    'Two real SW shell versions with identical compiled JS and changed index/appData; real isolated educational API; no run submissions',
  checks: [],
};
const button = (page, name) => page.getByRole('button', { name, exact: true });
const close = async (server) => {
  if (server?.listening) {
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
  }
};
async function deploy(name) {
  await cp(versions[name].directory, served, { recursive: true });
}
async function release(page) {
  return page.locator('meta[name="flowdesk-test-release"]').getAttribute('content');
}
async function warm(page, origin) {
  await page.goto(origin + '/workspace-access');
  await page.waitForFunction(
    async () =>
      (await navigator.serviceWorker.getRegistration())?.active?.state === 'activated' &&
      !!navigator.serviceWorker.controller,
    undefined,
    { timeout: 45000 },
  );
  // Use the already controlled page; do not introduce a test-only CDP reload.
  // Actual window.location.reload is exercised by both user-facing scenarios below.
  await page.waitForFunction(
    async () => {
      const cached = await caches.match(location.origin + '/index.html');
      return !!cached && (await cached.text()).includes('flowdesk-test-release');
    },
    undefined,
    { timeout: 45000 },
  );
  await page.getByRole('heading', { name: 'Verify workspace access' }).waitFor();
  assert.equal(await release(page), 'A');
}
async function verify(page) {
  await page.getByLabel('Workspace credential').fill(operator);
  await button(page, 'Verify access').click();
  await page.locator('[data-workflow-id="product-plan"]').click();
}
async function readyB(page) {
  await deploy('B');
  await button(page, 'Check for updates').click();
  await expect(
    page.getByRole('heading', { name: 'An application update is ready', exact: true }),
  ).toBeVisible({ timeout: 45000 });
  assert.equal(await release(page), 'A');
}
try {
  await deploy('A');
  api.listen(0, '127.0.0.1');
  await once(api, 'listening');
  host = createDesktopHost({
    directory: served,
    apiOrigin: `http://127.0.0.1:${api.address().port}`,
  });
  host.listen(0, '127.0.0.1');
  await once(host, 'listening');
  const origin = `http://127.0.0.1:${host.address().port}`;
  const fixture = JSON.parse(await readFile('fixtures/ch12-runs.json', 'utf8')).initial;
  async function put(path, data) {
    const r = await fetch(origin + path, {
      method: 'PUT',
      headers: { Authorization: 'Bearer ' + operator, 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    assert.equal(r.status, 200);
    return r.json();
  }
  for (const p of fixture.snapshot.personas) await put('/api/personas/' + p.id, p);
  await put('/api/workflows/product-plan', fixture.snapshot.workflow.draft);
  browser = await chromium.launch({ headless: true });
  context = await browser.newContext({
    viewport: { width: 1500, height: 1100 },
    deviceScaleFactor: 2,
  });
  let page = await context.newPage();
  let cancelDiscard = false;
  page.on('dialog', (dialog) =>
    cancelDiscard && dialog.message().startsWith('Discard unapplied')
      ? dialog.dismiss()
      : dialog.accept(),
  );
  page.on('pageerror', (e) => pageErrors.push(e.message));
  await warm(page, origin);
  await verify(page);
  await button(page, 'Make available locally').click();
  await expect(
    page.getByText('Desktop copy available to this browser profile.', { exact: true }),
  ).toBeVisible();
  await button(page, 'Lock workspace').click();
  await page.getByRole('link', { name: 'Open local drafts' }).click();
  await button(page, 'Open local copy').click();
  await page.getByLabel('Workflow name', { exact: true }).fill('Update-safe local draft');
  await button(page, 'Apply name').click();
  await page
    .getByLabel('Workflow name', { exact: true })
    .fill('Unapplied input must stay until consent');
  phase = 'local-update';
  await readyB(page);
  await button(page, 'Continue editing').click();
  await expect(page.getByLabel('Workflow name', { exact: true })).toHaveValue(
    'Unapplied input must stay until consent',
  );
  assert.equal(await release(page), 'A');
  await page
    .getByRole('region', { name: 'Application updates', exact: true })
    .screenshot({ path: join(output, 'ready-continue.png') });
  result.checks.push('real-version-ready-and-continue-preserves-input');
  cancelDiscard = true;
  await button(page, 'Protect and reload').click();
  await expect(
    page.getByText('Reload was blocked or cancelled. Your current session is retained.', {
      exact: true,
    }),
  ).toBeVisible();
  assert.equal(await release(page), 'A');
  await expect(page.getByLabel('Workflow name', { exact: true })).toHaveValue(
    'Unapplied input must stay until consent',
  );
  cancelDiscard = false;
  result.checks.push('cancelled-discard-keeps-input-and-version');
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    window.__restoreUpdateStorage = () => {
      Storage.prototype.setItem = original;
    };
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith('flowdesk.desktop-draft.v1:'))
        throw new DOMException('controlled quota', 'QuotaExceededError');
      return original.call(this, key, value);
    };
  });
  await button(page, 'Protect and reload').click();
  await expect(page.getByText(/Local copy not confirmed/)).toBeVisible();
  assert.equal(await release(page), 'A');
  await expect(page.getByLabel('Workflow name', { exact: true })).toHaveValue(
    'Unapplied input must stay until consent',
  );
  await page
    .getByRole('region', { name: 'Application updates', exact: true })
    .screenshot({ path: join(output, 'protection-blocked.png') });
  result.checks.push('controlled-storage-failure-blocks-reload');
  await page.evaluate(() => window.__restoreUpdateStorage());
  await Promise.all([
    page.waitForEvent('domcontentloaded'),
    button(page, 'Protect and reload').click(),
  ]);
  await page.getByRole('heading', { name: 'Local drafts', exact: true }).waitFor();
  assert.equal(await release(page), 'B');
  await button(page, 'Open local copy').click();
  await expect(page.getByLabel('Workflow name', { exact: true })).toHaveValue(
    'Update-safe local draft',
  );
  await page.screenshot({ path: join(output, 'local-restored-b.png') });
  assert.equal(requests.filter((r) => r.phase === 'local-update').length, 0);
  result.checks.push('local-frame-restored-on-new-version-without-api');
  await context.close();
  context = undefined;
  // A fresh browser context checks protected v2 recovery without any local-copy opt-in.
  await deploy('A');
  context = await browser.newContext({
    viewport: { width: 1500, height: 1100 },
    deviceScaleFactor: 2,
  });
  page = await context.newPage();
  page.on('dialog', (d) => d.accept());
  page.on('pageerror', (e) => pageErrors.push(e.message));
  phase = 'verified-setup';
  await warm(page, origin);
  await verify(page);
  await page.locator('#workflow-name').fill('Update-safe protected draft');
  await page.locator('#workflow-name').press('Enter');
  await page.locator('[data-node-id="plan"]').click();
  await page.locator('#node-label').fill('Unapplied verified label');
  phase = 'verified-update';
  await readyB(page);
  await button(page, 'Continue editing').click();
  await expect(page.locator('#node-label')).toHaveValue('Unapplied verified label');
  await page
    .getByRole('region', { name: 'Application updates', exact: true })
    .screenshot({ path: join(output, 'verified-ready.png') });
  await Promise.all([
    page.waitForEvent('domcontentloaded'),
    button(page, 'Protect and reload').click(),
  ]);
  await page.getByRole('heading', { name: 'Verify workspace access' }).waitFor();
  assert.equal(await release(page), 'B');
  const storage = await page.evaluate(() => ({
    desktop: Object.keys(localStorage).filter((k) => k.startsWith('flowdesk.desktop-draft.v1:')),
    scoped: JSON.parse(
      localStorage.getItem('flowdesk.workflow-draft.v2:update-check:local-operator'),
    ),
  }));
  assert.equal(storage.desktop.length, 0);
  assert.equal(storage.scoped.frame.draft.name, 'Update-safe protected draft');
  assert.notEqual(
    storage.scoped.frame.draft.nodes.find((n) => n.id === 'plan').label,
    'Unapplied verified label',
  );
  await page.getByLabel('Workspace credential').fill(operator);
  await button(page, 'Verify access').click();
  await button(page, 'Restore local draft').click();
  await expect(page.locator('#workflow-name')).toHaveValue('Update-safe protected draft');
  result.checks.push('verified-v2-recovery-requires-fresh-access-without-local-opt-in');
  assert(requests.filter((r) => r.phase === 'verified-update').every((r) => r.method === 'GET'));
  assert.equal(requests.filter((r) => r.method === 'POST').length, 0);
  assert.deepEqual(pageErrors, []);
  const debug = await page.evaluate(() => fetch('/ngsw/state').then((r) => r.text()));
  assert(debug.includes(versions.B.manifestHash));
  result.checks.push('latest-worker-manifest-and-no-domain-writes');
  const retained = await page.evaluate(() => JSON.stringify(localStorage));
  assert(!retained.includes(operator));
  Object.assign(result, {
    status: 'passed',
    browser: await browser.version(),
    origin,
    versions: {
      A: { manifestHash: versions.A.manifestHash, indexSha256: versions.A.indexSha256 },
      B: { manifestHash: versions.B.manifestHash, indexSha256: versions.B.indexSha256 },
    },
    requests,
    pageErrors,
    runPostCount: 0,
    modelCalls: 0,
    compiledCodeIdentical: true,
    fixtureDifference:
      'Index release meta plus appData; both ngsw.json manifests generated with installed Angular SW CLI. No second source build or remote deployment.',
    storageFailure: 'Controlled Storage.setItem refusal, not actual browser quota exhaustion',
    installedWindowObserved: false,
  });
} catch (error) {
  result.status = 'failed';
  result.error = error.stack;
  if (context) {
    try {
      result.failureWorkerState = await context.pages()[0].evaluate(async () => ({
        url: location.href,
        controller: navigator.serviceWorker.controller?.scriptURL,
        registrations: (await navigator.serviceWorker.getRegistrations()).map((r) => ({
          scope: r.scope,
          active: r.active?.state,
          installing: r.installing?.state,
          waiting: r.waiting?.state,
        })),
        cacheNames: await caches.keys(),
      }));
    } catch {
      /* Context may already be gone. */
    }
  }
  process.exitCode = 1;
} finally {
  if (context) await context.close();
  if (browser) await browser.close();
  await close(host);
  await close(api);
  await rm(temporary, { recursive: true, force: true });
  result.finishedAt = new Date().toISOString();
  await writeFile(join(output, 'summary.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(
    JSON.stringify({ status: result.status, checks: result.checks, error: result.error }),
  );
}
