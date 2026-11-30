import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { once } from 'node:events';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import {
  loadAngularDelivery,
  captureBrowserBuild,
  createAngularDeliveryRehearsal,
} from './angular-delivery.mjs';
const root = fileURLToPath(new URL('../', import.meta.url)),
  out = join(root, 'ci-artifacts/angular-delivery');
await mkdir(out, { recursive: true });
const record = {
  scope:
    'Selected configuration checked in a loopback-only Node rehearsal, not Firebase emulation or cloud acceptance',
  checks: [],
  modelCalls: 0,
  publicationStatus: 'not-published',
  requests: [],
};
let peer, host, browser;
const close = (server) =>
  server
    ? new Promise((done) => {
        server.closeAllConnections();
        server.close(done);
      })
    : Promise.resolve();
try {
  const delivery = await loadAngularDelivery(root),
    build = await captureBrowserBuild(root, delivery.release.buildDirectory);
  record.targetDigest = delivery.targetDigest;
  record.buildDigest = build.digest;
  record.buildFiles = build.files;
  record.prerequisites = delivery.release.prerequisites;
  record.cloudRunTarget = delivery.release.cloudRunTarget;
  record.checks.push('strict-declaration-and-unverified-target');
  peer = createServer((req, res) => {
    record.requests.push({ method: req.method, path: req.url, status: 503 });
    res.writeHead(503, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ error: 'Controlled local API unavailable.' }));
  });
  peer.listen(0, '127.0.0.1');
  await once(peer, 'listening');
  const apiOrigin = 'http://127.0.0.1:' + peer.address().port;
  host = createAngularDeliveryRehearsal({ delivery, build, apiOrigin });
  host.listen(0, '127.0.0.1');
  await once(host, 'listening');
  const origin = 'http://127.0.0.1:' + host.address().port;
  record.origin = origin;
  record.apiSubstitution =
    'A test-owned plain loopback HTTP peer replaces the proposed Cloud Run target. No cloud request or credential is used.';
  for (const p of ['/api', '/api/nested?value=1']) {
    const r = await fetch(origin + p);
    assert.equal(r.status, 503);
    assert.match(r.headers.get('content-type'), /application\/json/);
    assert.equal(r.headers.get('cache-control'), 'no-store');
    assert((await r.json()).error);
  }
  const post = await fetch(origin + '/api/probe', {
    method: 'POST',
    body: 'controlled local rejection',
  });
  assert.equal(post.status, 503);
  record.checks.push('api-root-subtree-query-and-controlled-post');
  for (const p of ['/workspace-access', '/local-drafts', '/workflows', '/api-other']) {
    const r = await fetch(origin + p);
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('cache-control'), 'no-store');
    assert.equal(await r.text(), build.readAsset('/index.html').toString());
  }
  const manifest = await fetch(origin + '/manifest.webmanifest');
  assert.equal((await manifest.json()).start_url, '/workspace-access');
  record.checks.push('static-assets-and-spa-navigation');
  browser = await chromium.launch({ headless: true });
  record.browser = browser.version();
  const context = await browser.newContext({
    viewport: { width: 1100, height: 900 },
    deviceScaleFactor: 2,
  });
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.goto(origin + '/workspace-access');
  await page.getByRole('heading', { name: 'Verify workspace access' }).waitFor();
  await page.waitForFunction(
    async () => !!(await navigator.serviceWorker.getRegistration())?.active,
    undefined,
    { timeout: 45000 },
  );
  await page.reload();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await page.getByLabel('Workspace credential').fill('rehearsal-non-secret');
  await page.getByRole('button', { name: 'Verify access', exact: true }).click();
  await page.getByRole('alert').waitFor();
  await page.getByLabel('Workspace credential').fill('');
  record.visibleError = await page.getByRole('alert').textContent();
  const capture = join(out, 'delivery-access-unavailable.png');
  await page.locator('main').screenshot({ path: capture });
  record.screenshot = {
    file: 'delivery-access-unavailable.png',
    sha256: createHash('sha256')
      .update(await readFile(capture))
      .digest('hex'),
    kind: 'Native unchanged Angular access UI served by the bounded local config rehearsal; controlled API 503, no hosted/cloud observation',
  };
  record.checks.push('native-angular-api-unavailable-feedback');
  const cache = await page.evaluate(async () => ({
    controller: navigator.serviceWorker.controller?.scriptURL,
    caches: await Promise.all(
      (await caches.keys()).map(async (name) => ({
        name,
        urls: (await (await caches.open(name)).keys()).map((r) => new URL(r.url).pathname),
      })),
    ),
    persistentValues: [...Object.values(localStorage), ...Object.values(sessionStorage)],
  }));
  const cached = cache.caches.flatMap((x) => x.urls);
  const resources = JSON.parse(build.readAsset('/ngsw.json')).assetGroups[0].urls;
  assert(resources.every((p) => cached.includes(p)));
  assert(!cached.some((p) => p === '/api' || p.startsWith('/api/') || p === '/tasks.json'));
  assert(!cache.persistentValues.some((v) => v.includes('rehearsal-non-secret')));
  record.cache = { controller: cache.controller, caches: cache.caches };
  record.checks.push('worker-resource-cache-distinct-from-http-no-store');
  await hostClose();
  async function hostClose() {
    const current = host;
    host = undefined;
    await close(current);
  }
  record.deliveryHostStopped = true;
  const fresh = await context.newPage();
  let workerResponses = 0;
  fresh.on('response', (r) => {
    if (r.fromServiceWorker()) workerResponses++;
  });
  await fresh.goto(origin + '/workspace-access', { waitUntil: 'domcontentloaded' });
  await fresh.getByRole('heading', { name: 'Verify workspace access' }).waitFor();
  assert(await fresh.evaluate(() => !!navigator.serviceWorker.controller));
  await fresh.getByRole('link', { name: 'Open local drafts' }).click();
  await fresh.getByRole('heading', { name: 'Local drafts', exact: true }).waitFor();
  assert(workerResponses > 0);
  record.hostOutage = {
    serviceWorkerResponses: workerResponses,
    online: await fresh.evaluate(() => navigator.onLine),
    route: new URL(fresh.url()).pathname,
    condition: 'Actual test delivery host stopped; no offline emulation; machine network unchanged',
  };
  record.checks.push('cached-fresh-page-and-local-route-after-host-stop');
  assert.equal(pageErrors.length, 0);
  record.runPostCount = record.requests.filter(
    (r) => r.method === 'POST' && r.path === '/api/workflow-runs',
  ).length;
  assert.equal(record.runPostCount, 0);
  record.status = 'passed';
} catch (error) {
  record.status = 'failed';
  record.error = error.message;
  process.exitCode = 1;
} finally {
  if (browser) await browser.close();
  await close(host);
  await close(peer);
  record.ownedResourcesClosed = true;
  await writeFile(join(out, 'summary.json'), JSON.stringify(record, null, 2) + '\n');
  console.log(
    JSON.stringify({
      status: record.status,
      checks: record.checks,
      modelCalls: 0,
      publicationStatus: record.publicationStatus,
    }),
  );
}
