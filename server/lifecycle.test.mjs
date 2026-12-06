import { request as httpRequest } from 'node:http';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { Repository } from './repository.mjs';
import { RunRepository } from './run-repository.mjs';
import { createApi } from './server.mjs';
import { testAccess, testAccessEnv, operatorKey } from './test-access.mjs';
test('health is public and minimal; API access remains required', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'flowdesk-health-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const library = new Repository(dir);
  const server = createApi(
    library,
    new RunRepository(library, {
      runtime: {
        executor: 'educational-v1',
        admit() {},
        async ready() {},
        execute() {
          throw Error('unused');
        },
      },
    }),
    testAccess(),
  );
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(
    () =>
      new Promise((r) => {
        server.close(r);
        server.closeAllConnections();
      }),
  );
  const origin = 'http://127.0.0.1:' + server.address().port;
  const health = await fetch(origin + '/healthz');
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { status: 'ok' });
  assert.equal((await fetch(origin + '/api/workflow-library')).status, 401);
});
for (const signal of ['SIGTERM', 'SIGINT'])
  test(`${signal}: real process rejects a pending-body write, interrupts work and flushes before exit`, async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'flowdesk-lifecycle-'));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const module = (name) => new URL(name, import.meta.url).href;
    const runner = join(dir, 'server.mjs'),
      worker = join(dir, 'waiting.mjs');
    await writeFile(worker, 'setInterval(()=>{},1000);');
    await writeFile(
      runner,
      `import{Repository}from${JSON.stringify(module('./repository.mjs'))};import{RunRepository}from${JSON.stringify(module('./run-repository.mjs'))};import{createApi}from${JSON.stringify(module('./server.mjs'))};import{installShutdown}from${JSON.stringify(module('./lifecycle.mjs'))};import{executeIsolatedRun}from${JSON.stringify(module('./isolated-executor.mjs'))};import{readFile}from'node:fs/promises';import{pathToFileURL}from'node:url';const f=JSON.parse(await readFile(${JSON.stringify(new URL('../fixtures/ch12-runs.json', import.meta.url).pathname)},'utf8'));const lib=new Repository(${JSON.stringify(dir)});for(const p of f.initial.snapshot.personas)await lib.savePersona(p);const saved=await lib.saveWorkflow(f.initial.snapshot.workflow.draft);const runs=new RunRepository(lib,{execute:(run,{signal})=>executeIsolatedRun(run,{signal,workerURL:pathToFileURL(${JSON.stringify(worker)})})});const server=createApi(lib,runs);installShutdown({server,runs,store:lib.store});server.on('request',req=>{if(req.url.includes('late-fixture'))console.log('late-body-admitted');});for(const sig of ['SIGTERM','SIGINT'])process.on(sig,()=>console.log('stopping'));server.listen(0,'127.0.0.1',()=>console.log(JSON.stringify({port:server.address().port,id:saved.draft.id,revision:saved.revision})));`,
    );
    const child = spawn(process.execPath, [runner], {
      env: { ...process.env, ...testAccessEnv, FLOWDESK_EXECUTOR: 'educational-v1' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    t.after(() => {
      if (child.exitCode === null) child.kill('SIGKILL');
    });
    let stdout = '',
      stderr = '';
    child.stdout.on('data', (d) => (stdout += d));
    child.stderr.on('data', (d) => (stderr += d));
    let ready;
    for (let i = 0; i < 150; i++) {
      try {
        ready = JSON.parse(stdout.trim().split('\n')[0]);
        break;
      } catch {
        await new Promise((r) => setTimeout(r, 20));
      }
    }
    assert(ready, stderr);
    const request = fetch('http://127.0.0.1:' + ready.port + '/api/workflow-runs', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + operatorKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        submissionId: crypto.randomUUID(),
        workflowId: ready.id,
        workflowRevision: ready.revision,
        idea: 'controlled',
      }),
    }).catch(() => null);
    let file, record;
    for (let i = 0; i < 150; i++) {
      try {
        file = (await readdir(join(dir, 'runs'))).find((x) => x.endsWith('.json'));
        if (file) {
          record = JSON.parse(await readFile(join(dir, 'runs', file), 'utf8'));
          break;
        }
      } catch {}
      await new Promise((r) => setTimeout(r, 20));
    }
    assert.equal(record?.status, 'running');
    const latePersona = {
      ...JSON.parse(await readFile(new URL('../fixtures/ch12-runs.json', import.meta.url), 'utf8'))
        .initial.snapshot.personas[0],
      id: 'late-fixture-persona',
    };
    const lateBody = JSON.stringify(latePersona);
    let late;
    const lateResponse = new Promise((resolve) => {
      late = httpRequest(
        {
          hostname: '127.0.0.1',
          port: ready.port,
          path: '/api/personas/late-fixture-persona',
          method: 'PUT',
          headers: { Authorization: 'Bearer ' + operatorKey, 'Content-Type': 'application/json' },
        },
        (response) => {
          response.resume();
          response.on('end', () => resolve(response.statusCode));
        },
      );
      late.on('error', () => resolve('closed'));
      late.write(lateBody[0]);
    });
    for (let i = 0; i < 100 && !stdout.includes('late-body-admitted'); i++)
      await new Promise((r) => setTimeout(r, 10));
    assert(stdout.includes('late-body-admitted'));
    const exited = once(child, 'exit');
    child.kill(signal);
    for (let i = 0; i < 100 && !stdout.includes('stopping'); i++)
      await new Promise((r) => setTimeout(r, 10));
    assert(stdout.includes('stopping'));
    late.end(lateBody.slice(1));
    assert.equal(await lateResponse, 503);

    const timeout = setTimeout(() => child.kill('SIGKILL'), 6000);
    const [code] = await exited;
    clearTimeout(timeout);
    await request;
    assert.equal(code, 0, stderr);
    const stored = JSON.parse(await readFile(join(dir, 'runs', file), 'utf8'));
    assert.equal(stored.status, 'failed');
    assert.equal(stored.error.code, 'interrupted');
    assert(stored.nodeResults.every((n) => n.reason === 'interrupted'));
    const persistedLibrary = JSON.parse(await readFile(join(dir, 'library.json'), 'utf8'));
    assert(!persistedLibrary.personas.some((p) => p.id === 'late-fixture-persona'));
    assert.equal(stderr, '');
  });
