// Production service-worker acceptance; controlled API responses, no agent executor.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { mkdir, readFile, writeFile, readdir } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { createHash } from 'node:crypto';
import { chromium } from '@playwright/test';
import { createDesktopHost } from './serve-desktop.mjs';
const output = resolve('ci-artifacts/desktop-shell');
await mkdir(output, { recursive: true });
const dist = resolve('dist/flowdesk/browser');
const manifest = JSON.parse(await readFile(join(dist, 'manifest.webmanifest'), 'utf8'));
const ngsw = JSON.parse(await readFile(join(dist, 'ngsw.json'), 'utf8'));
const config = JSON.parse(await readFile('ngsw-config.json', 'utf8'));
assert.equal(manifest.name, 'FlowDesk');
assert.equal(manifest.display, 'standalone');
assert.equal(manifest.start_url, '/workspace-access');
assert.equal(manifest.scope, '/');
assert.deepEqual(config.dataGroups, []);
const resources = ngsw.assetGroups.flatMap((g) => g.urls);
assert(resources.includes('/index.html') && resources.includes('/manifest.webmanifest'));
for (const file of await readdir(dist))
  if (
    /\.(js|css)$/.test(file) &&
    !['ngsw-worker.js', 'safety-worker.js', 'worker-basic.min.js'].includes(file)
  )
    assert(resources.includes('/' + file), file);
assert(!resources.some((u) => u.startsWith('/api') || u.includes('tasks.json')));
for (const icon of manifest.icons) {
  const bytes = await readFile(join(dist, icon.src));
  assert.equal(bytes.toString('hex', 0, 8), '89504e470d0a1a0a');
  assert.equal(bytes.readUInt32BE(16) + 'x' + bytes.readUInt32BE(20), icon.sizes);
  assert(resources.includes('/' + icon.src));
}
const requests = [];
const api = createServer((req, res) => {
  requests.push({ method: req.method, path: req.url });
  const status =
    req.url === '/api/workflow-library' ? 401 : req.url === '/api/workflow-runs' ? 403 : 503;
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify({ code: 'shell-check-controlled', status }));
});
let host, browser;
const close = async (server) => {
  if (server?.listening) {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
};
const record = {
  scope:
    'Production shell and controlled API transport; no local editing or installed-window claim',
  status: 'running',
  checks: [],
};
try {
  api.listen(0, '127.0.0.1');
  await once(api, 'listening');
  host = createDesktopHost({
    directory: dist,
    apiOrigin: `http://127.0.0.1:${api.address().port}`,
  });
  host.listen(0, '127.0.0.1');
  await once(host, 'listening');
  const origin = `http://127.0.0.1:${host.address().port}`;
  browser = await chromium.launch({
    channel: process.env['FLOWDESK_E2E_CHANNEL'] === 'chrome' ? 'chrome' : undefined,
    headless: true,
  });
  const context = await browser.newContext({
    viewport: { width: 1100, height: 820 },
    deviceScaleFactor: 2,
  });
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
  await page.goto(origin + '/workspace-access');
  await page.getByRole('heading', { name: 'Verify workspace access' }).waitFor();
  await page.waitForFunction(
    async () => {
      const r = await navigator.serviceWorker.getRegistration();
      return !!r?.active;
    },
    undefined,
    { timeout: 45000 },
  );
  await page.reload();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await page.getByRole('heading', { name: 'Verify workspace access' }).waitFor();
  const snapshot = () =>
    page.evaluate(async () => ({
      controller: navigator.serviceWorker.controller?.scriptURL,
      caches: await Promise.all(
        (await caches.keys()).map(async (name) => ({
          name,
          urls: (await (await caches.open(name)).keys()).map((r) => new URL(r.url).pathname),
        })),
      ),
      localStorageKeys: Object.keys(localStorage),
    }));
  const cache = await snapshot();
  const cached = cache.caches.flatMap((c) => c.urls);
  assert(cached.includes('/index.html'));
  assert(
    resources.every((r) => cached.includes(r)),
    'All application resources must be cached before disconnected launch.',
  );
  record.checks.push('complete-versioned-shell');
  const statuses = await page.evaluate(async () => {
    const result = [];
    for (const [url, method] of [
      ['/api/workspace-access', 'GET'],
      ['/api/workflow-library', 'GET'],
      ['/api/workflow-runs', 'POST'],
      ['/tasks.json', 'GET'],
    ]) {
      const r = await fetch(url, { method });
      result.push({ url, method, status: r.status, contentType: r.headers.get('content-type') });
    }
    return result;
  });
  assert.deepEqual(
    statuses.map((x) => x.status),
    [503, 401, 403, 200],
  );
  record.checks.push('same-origin-api-forwarding-and-rejections');
  // HTML navigation Accept headers must not make API/task requests fall back to the shell.
  for (const pathname of ['/api', '/api/workspace-access', '/tasks.json']) {
    const p = await context.newPage();
    const response = await p.goto(origin + pathname);
    assert(!response.headers()['content-type'].includes('text/html'));
    if (pathname.startsWith('/api')) assert.equal(response.status(), 503);
    await p.close();
  }
  record.checks.push('navigation-exclusions');
  const cdp = await context.newCDPSession(page);
  await cdp.send('Page.enable');
  const installability = await cdp.send('Page.getInstallabilityErrors');
  const appManifest = await cdp.send('Page.getAppManifest');
  assert.deepEqual(installability.installabilityErrors, []);
  assert(!appManifest.errors?.length);
  record.checks.push('chromium-installability-and-manifest');
  // Keep the browser context/cache, close the old page and stop actual delivery.
  await close(host);
  await page.close();
  const reopened = await context.newPage();
  const served = [];
  reopened.on('response', (r) => {
    if (r.fromServiceWorker()) served.push(new URL(r.url()).pathname);
  });
  await reopened.goto(origin + '/workspace-access');
  await reopened.getByRole('heading', { name: 'Verify workspace access' }).waitFor();
  assert(await reopened.evaluate(() => !!navigator.serviceWorker.controller));
  assert(served.includes('/workspace-access'));
  await reopened.locator('main').screenshot({ path: join(output, 'shell-delivery-stopped.png') });
  record.checks.push('fresh-page-with-delivery-host-stopped');
  // Additional explicit browser network emulation; this is not machine disconnection.
  await context.setOffline(true);
  await reopened.reload();
  await reopened.getByRole('heading', { name: 'Verify workspace access' }).waitFor();
  await reopened.getByLabel('Workspace credential').fill('shell-check-non-secret');
  await reopened.getByRole('button', { name: 'Verify access', exact: true }).click();
  await reopened.getByRole('alert').waitFor();
  assert.match(await reopened.getByRole('alert').innerText(), /Access could not be verified/);
  await reopened
    .locator('main')
    .screenshot({ path: join(output, 'offline-access-unavailable.png') });
  const offlineRequests = await reopened.evaluate(async () => {
    const outcomes = [];
    for (const url of ['/api/workspace-access', '/api/workflow-library', '/tasks.json']) {
      try {
        const response = await fetch(url);
        outcomes.push({ url, status: response.status, type: response.headers.get('content-type') });
      } catch {
        outcomes.push({ url, failed: true });
      }
    }
    return outcomes;
  });
  assert(
    offlineRequests.every((r) => r.failed || (r.status >= 400 && !r.type?.includes('text/html'))),
  );
  record.checks.push('offline-shell-without-api-or-legacy-data-fallback');
  const finalCache = await reopened.evaluate(async () => ({
    controller: navigator.serviceWorker.controller?.scriptURL,
    caches: await Promise.all(
      (await caches.keys()).map(async (name) => ({
        name,
        urls: (await (await caches.open(name)).keys()).map((r) => new URL(r.url).pathname),
      })),
    ),
    localStorageKeys: Object.keys(localStorage),
  }));
  assert(
    !finalCache.caches
      .flatMap((c) => c.urls)
      .some((u) => u.startsWith('/api') || u.includes('tasks.json')),
  );
  assert.deepEqual(finalCache.localStorageKeys, []);
  assert.deepEqual(pageErrors, []);
  const cachedCredential = await reopened.evaluate(async () => {
    for (const name of await caches.keys())
      for (const r of await (await caches.open(name)).keys()) {
        const response = await (await caches.open(name)).match(r);
        if (response && (await response.text()).includes('shell-check-non-secret')) return true;
      }
    return false;
  });
  assert.equal(cachedCredential, false);
  record.checks.push('cache-and-credential-isolation');
  Object.assign(record, {
    status: 'passed',
    browser: await browser.version(),
    origin,
    resources,
    statuses,
    requests,
    cache: finalCache,
    serviceWorkerResponsesAfterHostStopped: served,
    offlineRequests,
    installability,
    manifestUrl: appManifest.url,
    pageErrors,
    modelCalls: 0,
    installedDesktopWindowObserved: false,
    screenshots: ['shell-delivery-stopped.png', 'offline-access-unavailable.png'],
  });
} catch (error) {
  Object.assign(record, { status: 'failed', error: error.stack });
  process.exitCode = 1;
} finally {
  if (browser) await browser.close();
  await close(host);
  await close(api);
  record.finishedAt = new Date().toISOString();
  record.sourceSha256 = createHash('sha256')
    .update(await readFile('ngsw-config.json'))
    .digest('hex');
  await writeFile(join(output, 'summary.json'), JSON.stringify(record, null, 2) + '\n');
  console.log(
    JSON.stringify({ status: record.status, checks: record.checks, error: record.error }),
  );
}
