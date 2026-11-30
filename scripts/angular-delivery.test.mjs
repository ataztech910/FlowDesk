import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, rm, symlink } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:http';
import { once } from 'node:events';
import {
  loadAngularDelivery,
  captureBrowserBuild,
  captureDeliveryInputs,
  createAngularDeliveryRehearsal,
  localApiOrigin,
} from './angular-delivery.mjs';
import {
  captureVerificationSources,
  confirmVerificationSources,
} from './ci-specification-gate.mjs';
const app = fileURLToPath(new URL('../', import.meta.url));
async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'flowdesk-delivery-test-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  for (const p of [
    'firebase.json',
    'release-profile.json',
    '.ai/contracts/ch18-angular-delivery.md',
  ]) {
    await mkdir(join(root, p, '..'), { recursive: true });
    await writeFile(join(root, p), await readFile(join(app, p)));
  }
  await mkdir(join(root, 'dist/flowdesk/browser'), { recursive: true });
  await writeFile(join(root, 'dist/flowdesk/browser/index.html'), '<h1>fixture shell</h1>');
  await writeFile(join(root, 'dist/flowdesk/browser/main-test.js'), 'window.fixture=true;');
  return root;
}
async function edit(root, p, fn) {
  const x = JSON.parse(await readFile(join(root, p)));
  fn(x);
  await writeFile(join(root, p), JSON.stringify(x, null, 2) + '\n');
}
async function listen(t, server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(
    () =>
      new Promise((done) => {
        server.closeAllConnections();
        server.close(done);
      }),
  );
  return 'http://127.0.0.1:' + server.address().port;
}
async function host(t, root, apiOrigin) {
  return listen(
    t,
    createAngularDeliveryRehearsal({
      delivery: await loadAngularDelivery(root),
      build: await captureBrowserBuild(root),
      apiOrigin,
    }),
  );
}

test('selected declarations preserve proposed target and unverified prerequisites', async (t) => {
  const root = await fixture(t),
    d = await loadAngularDelivery(root);
  assert.equal(d.release.publicationStatus, 'not-published');
  assert.throws(() => {
    d.release.publicationStatus = 'published';
  }, TypeError);
  assert.equal(d.release.cloudRunTarget.state, 'proposed-not-provisioned');
  assert(d.release.prerequisites.every((p) => p.state === 'unverified'));
  assert.match(d.targetDigest, /^[a-f0-9]{64}$/);
});
test('API ordering, public directory and HTTP cache treatment cannot drift silently', async (t) => {
  for (const change of [
    (x) => {
      x.hosting.rewrites.reverse();
    },
    (x) => {
      x.hosting.public = '.';
    },
    (x) => {
      x.hosting.headers[0].headers[0].value = 'public,max-age=3600';
    },
  ]) {
    const root = await fixture(t);
    await edit(root, 'firebase.json', change);
    await assert.rejects(loadAngularDelivery(root), /declaration/);
  }
});
test('unrecognized provider features and mismatched target references fail selected-profile checks', async (t) => {
  for (const change of [
    (x) => {
      x.hosting.cleanUrls = true;
    },
    (x) => {
      x.hosting.rewrites[0].run.serviceId = 'another-api';
    },
    (x) => {
      x.hosting.rewrites[1].run.region = 'another-region';
    },
  ]) {
    const root = await fixture(t);
    await edit(root, 'firebase.json', change);
    await assert.rejects(loadAngularDelivery(root), /declaration/);
  }
});
test('a local declaration cannot upgrade its own unverified cloud state', async (t) => {
  const root = await fixture(t);
  await edit(root, 'release-profile.json', (x) => {
    x.prerequisites[0].state = 'ready';
  });
  await assert.rejects(loadAngularDelivery(root), /declaration/);
});
test('configuration bytes and semantic companion bytes change target identity', async (t) => {
  const root = await fixture(t),
    a = await loadAngularDelivery(root);
  await writeFile(
    join(root, 'firebase.json'),
    (await readFile(join(root, 'firebase.json'), 'utf8')) + '\n',
  );
  const b = await loadAngularDelivery(root);
  assert.notEqual(a.targetDigest, b.targetDigest);
  await writeFile(
    join(root, '.ai/contracts/ch18-angular-delivery.md'),
    'Changed semantic companion',
  );
  assert.notEqual(b.targetDigest, (await loadAngularDelivery(root)).targetDigest);
});
test('captured build identity changes with publishable bytes and does not expose mutable storage', async (t) => {
  const root = await fixture(t),
    a = await captureBrowserBuild(root),
    bytes = a.readAsset('/index.html');
  bytes.fill(0);
  assert.equal(a.readAsset('/index.html').toString(), '<h1>fixture shell</h1>');
  await writeFile(join(root, 'dist/flowdesk/browser/main-test.js'), 'changed');
  assert.notEqual(a.digest, (await captureBrowserBuild(root)).digest);
});
test('static API and provider-reserved files cannot shadow route behavior', async (t) => {
  for (const p of ['api', 'api/record.json', '__/firebase/init.js']) {
    const root = await fixture(t),
      file = join(root, 'dist/flowdesk/browser', p);
    await mkdir(join(file, '..'), { recursive: true });
    await writeFile(file, 'forbidden static file');
    await assert.rejects(captureBrowserBuild(root), /shadow/);
  }
});
test('hidden and dependency files are excluded from the captured publishable set', async (t) => {
  const root = await fixture(t),
    a = await captureBrowserBuild(root);
  await writeFile(join(root, 'dist/flowdesk/browser/.private'), 'ignored');
  await mkdir(join(root, 'dist/flowdesk/browser/node_modules'));
  await writeFile(join(root, 'dist/flowdesk/browser/node_modules/a.js'), 'ignored');
  assert.equal(a.digest, (await captureBrowserBuild(root)).digest);
});
test('symlinked build and declaration inputs are rejected', async (t) => {
  const root = await fixture(t);
  await symlink(join(root, 'firebase.json'), join(root, 'dist/flowdesk/browser/linked.json'));
  await assert.rejects(captureBrowserBuild(root), /symbolic/);
  await assert.rejects(captureDeliveryInputs(root, ['../outside.json']));
});
test('a missing browser entry document cannot produce a deployable build snapshot', async (t) => {
  const root = await fixture(t);
  await rm(join(root, 'dist/flowdesk/browser/index.html'));
  await assert.rejects(captureBrowserBuild(root), /entry document/);
});
test('rehearsal rejects cloud URLs and credential-bearing or non-loopback upstreams', () => {
  for (const url of [
    'https://example.run.app',
    'http://169.254.169.254',
    'http://127.0.0.1.evil.test',
    'http://user:secret@127.0.0.1:4312',
    'http://127.0.0.1:4312/api',
    'http://127.0.0.1:4312/?secret=value',
  ])
    assert.throws(() => localApiOrigin(url), /loopback/);
  assert.equal(localApiOrigin('http://127.0.0.1:4312').hostname, '127.0.0.1');
});
test('API root/subtree/query/status/type use the local substitution, not the shell', async (t) => {
  const root = await fixture(t),
    requests = [];
  const peer = createServer((req, res) => {
    requests.push({ method: req.method, url: req.url });
    res.writeHead(503, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ error: 'controlled API unavailable' }));
  });
  const origin = await host(t, root, await listen(t, peer));
  for (const p of ['/api', '/api/nested?value=1']) {
    const r = await fetch(origin + p);
    assert.equal(r.status, 503);
    assert.match(r.headers.get('content-type'), /application\/json/);
    assert.equal(r.headers.get('cache-control'), 'no-store');
    assert.equal((await r.json()).error, 'controlled API unavailable');
  }
  const post = await fetch(origin + '/api/probe', { method: 'POST', body: 'controlled' });
  assert.equal(post.status, 503);
  assert.deepEqual(requests, [
    { method: 'GET', url: '/api' },
    { method: 'GET', url: '/api/nested?value=1' },
    { method: 'POST', url: '/api/probe' },
  ]);
});
test('real static bytes take precedence and selected SPA fallback remains HTML', async (t) => {
  const root = await fixture(t),
    origin = await host(t, root, 'http://127.0.0.1:1');
  const script = await fetch(origin + '/main-test.js');
  assert.equal(await script.text(), 'window.fixture=true;');
  assert.match(script.headers.get('content-type'), /javascript/);
  for (const p of ['/workspace-access', '/local-drafts', '/api-other', '/missing.js']) {
    const r = await fetch(origin + p);
    assert.equal(r.status, 200);
    assert.match(r.headers.get('content-type'), /text\/html/);
    assert.equal(r.headers.get('cache-control'), 'no-store');
    assert.equal(await r.text(), '<h1>fixture shell</h1>');
  }
  assert.equal((await fetch(origin + '/local-drafts', { method: 'POST' })).status, 405);
  assert.equal((await fetch(origin + '/local-drafts', { method: 'HEAD' })).status, 200);
  assert.equal((await fetch(origin + '/__/firebase/init.js')).status, 501);
});
test('unreachable loopback peer produces a JSON transport failure', async (t) => {
  const root = await fixture(t),
    origin = await host(t, root, 'http://127.0.0.1:1'),
    r = await fetch(origin + '/api/probe');
  assert.equal(r.status, 502);
  assert.match(r.headers.get('content-type'), /application\/json/);
  assert((await r.json()).error.includes('unavailable'));
});
test('new root delivery inputs are included in verification source capture', async () => {
  const captured = await captureVerificationSources(app);
  assert(captured.some((x) => x.path === 'firebase.json'));
  assert(captured.some((x) => x.path === 'release-profile.json'));
});
