import { draftSchema as oldDraftSchema } from '../fixtures/ch19-old-contracts.mjs';
import { testAccess, testAccessEnv, authorizedFetch as fetch } from './test-access.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile, writeFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { Repository } from './repository.mjs';
import { personaSchema, draftSchema, librarySchema } from './contracts.mjs';
import { createApi } from './server.mjs';

const fixtures = JSON.parse(
  await readFile(new URL('../fixtures/ch12-persistence.json', import.meta.url), 'utf8'),
);
const persona = personaSchema.parse(fixtures.personas[0].value);
const draft = draftSchema.parse(fixtures.drafts[0].value);
async function directory(t) {
  const path = await mkdtemp(join(tmpdir(), 'flowdesk-ch12-'));
  t.after(() => rm(path, { recursive: true, force: true }));
  return path;
}
async function api(t, repository) {
  const server = createApi(repository, undefined, testAccess());
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(
    () =>
      new Promise((resolve) => {
        server.close(resolve);
        server.closeAllConnections();
      }),
  );
  return `http://127.0.0.1:${server.address().port}`;
}
const put = (url, value) =>
  fetch(url, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(value),
  });

test('shared persona/draft fixtures and nonfinite temperatures', () => {
  for (const fixture of fixtures.personas)
    assert.equal(personaSchema.safeParse(fixture.value).success, fixture.valid);
  for (const fixture of fixtures.drafts)
    assert.equal(draftSchema.safeParse(fixture.value).success, fixture.valid);
  assert.equal(
    personaSchema.safeParse({
      ...persona,
      modelProfile: { ...persona.modelProfile, temperature: Infinity },
    }).success,
    false,
  );
  assert.equal(
    librarySchema.safeParse({ personas: [persona, persona], workflows: [] }).success,
    false,
  );
});
test('concurrent saves, replacement revision, and persona upsert', async (t) => {
  const repository = new Repository(await directory(t));
  assert.deepEqual(await repository.read(), { personas: [], workflows: [] });
  const [first] = await Promise.all([
    repository.saveWorkflow(draft),
    repository.saveWorkflow({ ...draft, id: 'second' }),
  ]);
  const replacement = await repository.saveWorkflow({ ...draft, name: 'Changed' });
  assert.notEqual(first.revision, replacement.revision);
  assert.equal((await repository.read()).workflows.length, 2);
  await repository.savePersona(persona);
  await repository.savePersona({ ...persona, name: 'Updated' });
  assert.deepEqual((await repository.read()).personas, [{ ...persona, name: 'Updated' }]);
});
test('pre-rename failure preserves exact bytes and does not poison the queue', async (t) => {
  const path = await directory(t);
  let fail = false;
  const repository = new Repository(path, {
    beforeRename: async () => {
      if (fail) throw new Error('injected');
    },
  });
  await repository.saveWorkflow(draft);
  const old = await readFile(join(path, 'library.json'), 'utf8');
  fail = true;
  await assert.rejects(repository.saveWorkflow({ ...draft, name: 'Lost' }), {
    code: 'storage-failure',
  });
  assert.equal(await readFile(join(path, 'library.json'), 'utf8'), old);
  assert.deepEqual(await readdir(path), ['library.json']);
  fail = false;
  await repository.saveWorkflow({ ...draft, name: 'Recovered' });
  assert.equal((await repository.read()).workflows[0].draft.name, 'Recovered');
});
test('corrupt and contract-invalid stored data cannot be silently overwritten', async (t) => {
  const path = await directory(t);
  const repository = new Repository(path);
  for (const raw of ['broken json', '{"personas":[],"workflows":[],"secret":true}']) {
    await writeFile(join(path, 'library.json'), raw);
    await assert.rejects(repository.read(), { code: 'invalid-stored-data' });
    await assert.rejects(repository.savePersona(persona), { code: 'invalid-stored-data' });
    assert.equal(await readFile(join(path, 'library.json'), 'utf8'), raw);
  }
});
test('HTTP rejects malformed, mismatched, unknown, and oversized requests without writing', async (t) => {
  const repository = new Repository(await directory(t));
  const base = await api(t, repository);
  assert.equal((await put(`${base}/api/personas/other`, persona)).status, 400);
  assert.equal(
    (await put(`${base}/api/personas/planner`, { ...persona, apiKey: 'secret' })).status,
    400,
  );
  assert.equal((await put(`${base}/api/personas/planner`, { ...persona, name: ' ' })).status, 400);
  assert.equal(
    (await fetch(`${base}/api/personas/planner`, { method: 'PUT', body: '{}' })).status,
    415,
  );
  assert.equal(
    (
      await fetch(`${base}/api/personas/planner`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: '{',
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await put(`${base}/api/personas/planner`, {
        ...persona,
        instructions: 'x'.repeat(1024 * 1024),
      })
    ).status,
    413,
  );
  assert.equal((await fetch(`${base}/api/missing`)).status, 404);
  assert.equal((await fetch(`${base}/api/personas/planner`)).status, 405);
  assert.deepEqual(await repository.read(), { personas: [], workflows: [] });
  const encoded = { ...draft, id: '../not-a-file' };
  assert.equal(
    (await put(`${base}/api/workflows/${encodeURIComponent(encoded.id)}`, encoded)).status,
    200,
  );
  assert.equal((await repository.read()).workflows[0].draft.id, encoded.id);
});
test('HTTP storage failure is sanitized and corrupt libraries fail visibly', async (t) => {
  const path = await directory(t);
  const base = await api(
    t,
    new Repository(path, {
      beforeRename: async () => {
        throw new Error('/private/secret');
      },
    }),
  );
  const response = await put(`${base}/api/workflows/workflow`, draft);
  assert.equal(response.status, 500);
  assert.deepEqual(await response.json(), {
    code: 'storage-failure',
    message: 'The library could not be saved.',
  });
  await writeFile(join(path, 'library.json'), '{}');
  const corrupt = await fetch(`${base}/api/workflow-library`);
  assert.equal(corrupt.status, 500);
  assert.equal((await corrupt.json()).code, 'invalid-stored-data');
});

async function child(t, path) {
  const process = spawn(
    globalThis.process.execPath,
    [new URL('./server.mjs', import.meta.url).pathname],
    {
      env: { ...globalThis.process.env, ...testAccessEnv, FLOWDESK_DATA_DIR: path, PORT: '0' },
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  const exited = once(process, 'exit');
  const stop = async () => {
    if (process.exitCode === null) process.kill('SIGTERM');
    await exited;
  };
  t.after(stop);
  const base = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Server startup timeout')), 5000);
    let output = '';
    process.stdout.on('data', (chunk) => {
      output += chunk;
      const match = /http:\/\/127\.0\.0\.1:\d+/.exec(output);
      if (match) {
        clearTimeout(timer);
        resolve(match[0]);
      }
    });
    process.once('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    process.once('exit', () => {
      clearTimeout(timer);
      reject(new Error('Server exited'));
    });
  });
  return { base, stop };
}
test('saved persona references survive a real backend process restart', async (t) => {
  const path = await directory(t);
  const first = await child(t, path);
  assert.equal((await put(`${first.base}/api/personas/planner`, persona)).status, 200);
  const savedResponse = await put(`${first.base}/api/workflows/workflow`, draft);
  assert.equal(savedResponse.status, 200);
  const saved = await savedResponse.json();
  await first.stop();
  const second = await child(t, path);
  const response = await fetch(`${second.base}/api/workflow-library`);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { personas: [persona], workflows: [saved] });
  await second.stop();
});

test('description: old library reads leave exact original bytes untouched', async (t) => {
  const dir = await directory(t),
    original = JSON.stringify({ personas: [], workflows: [{ draft, revision: 'old' }] }, null, 3);
  await writeFile(join(dir, 'library.json'), original);
  const result = await new Repository(dir).read();
  assert(!Object.hasOwn(result.workflows[0].draft, 'description'));
  assert.equal(await readFile(join(dir, 'library.json'), 'utf8'), original);
});
test('description: local API and repository retain canonical Unicode text', async (t) => {
  const repository = new Repository(await directory(t)),
    origin = await api(t, repository);
  const description = '😀'.repeat(1000),
    reply = await put(origin + '/api/workflows/' + draft.id, { ...draft, description });
  assert.equal(reply.status, 200);
  assert.equal((await reply.json()).draft.description, description);
  assert.equal((await repository.read()).workflows[0].draft.description, description);
});
test('description: invalid input cannot replace an accepted saved workflow', async (t) => {
  const repository = new Repository(await directory(t));
  await repository.saveWorkflow({ ...draft, description: 'Keep' });
  const before = await repository.read(),
    origin = await api(t, repository);
  for (const description of [null, 8, '', ' not canonical ', 'a\rb', '😀'.repeat(1001)]) {
    assert.equal(
      (await put(origin + '/api/workflows/' + draft.id, { ...draft, description })).status,
      400,
    );
    assert.deepEqual(await repository.read(), before);
  }
});
test('description: frozen old strict reader rejects new metadata without mutation', () => {
  assert(oldDraftSchema.safeParse(draft).success);
  const data = { ...draft, description: 'New notes' },
    before = JSON.stringify(data);
  assert(!oldDraftSchema.safeParse(data).success);
  assert.equal(JSON.stringify(data), before);
  assert(draftSchema.safeParse(data).success);
});
