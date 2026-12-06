import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { JsonStore } from './json-store.mjs';
import { assertStore } from './store.mjs';
// Import and invoke this suite with another factory to qualify a future adapter.
export function registerStoreContract(name, create) {
  test(`${name}: missing reads/listing, exact roundtrip and atomic failure`, async (t) => {
    const store = assertStore(await create(t));
    assert.equal(await store.read('library.json'), null);
    assert.deepEqual(await store.list('runs/'), []);
    await store.write('library.json', '{"value":1}');
    assert.equal(await store.read('library.json'), '{"value":1}');
    await assert.rejects(
      store.write('library.json', '{"value":2}', {
        beforeCommit: async () => {
          throw Error('controlled failure');
        },
      }),
    );
    assert.equal(await store.read('library.json'), '{"value":1}');
    await store.write('runs/one.json', '{}');
    await store.write('runs/two.json', '{}');
    assert.deepEqual(await store.list('runs/'), ['runs/one.json', 'runs/two.json']);
    await store.flush();
  });
  test(`${name}: workflow descriptions survive repository storage without rewriting old reads`, async (t) => {
    const { Repository } = await import('./repository.mjs');
    const store = assertStore(await create(t));
    const repository = new Repository(undefined, { store });
    const draft = { id: 'old-workflow', name: 'Old workflow', nodes: [], connections: [] };
    const original = JSON.stringify(
      { personas: [], workflows: [{ draft, revision: 'old' }] },
      null,
      3,
    );
    await store.write('library.json', original);
    assert(!Object.hasOwn((await repository.read()).workflows[0].draft, 'description'));
    assert.equal(await store.read('library.json'), original);
    const description = '😀'.repeat(1000);
    const saved = await repository.saveWorkflow({ ...draft, description });
    await store.flush();
    const reopened = new Repository(undefined, { store });
    assert.deepEqual((await reopened.read()).workflows[0], saved);
    assert.equal(
      JSON.parse(await store.read('library.json')).workflows[0].draft.description,
      description,
    );
    const before = await store.read('library.json');
    for (const invalid of [null, '', ' padded ', 'a\rb', '😀'.repeat(1001)]) {
      await assert.rejects(repository.saveWorkflow({ ...draft, description: invalid }));
      assert.equal(await store.read('library.json'), before);
    }
  });
  test(`${name}: serialized updates do not lose writes and rejected work does not poison queue`, async (t) => {
    const store = await create(t);
    await store.write('counter.json', '0');
    await Promise.all(
      Array.from({ length: 20 }, () =>
        store.exclusive(async () => {
          const n = JSON.parse(await store.read('counter.json'));
          await store.write('counter.json', JSON.stringify(n + 1));
        }),
      ),
    );
    assert.equal(await store.read('counter.json'), '20');
    await assert.rejects(
      store.exclusive(async () => {
        throw Error('controlled transaction');
      }),
    );
    await store.exclusive(async () => store.write('counter.json', '21'));
    await store.flush();
    assert.equal(await store.read('counter.json'), '21');
  });
  test(`${name}: flush waits for admitted transactions and writes; keys cannot escape`, async (t) => {
    const store = await create(t);
    let release;
    const blocked = new Promise((r) => (release = r));
    let entered;
    const started = new Promise((r) => (entered = r));
    const transaction = store.exclusive(async () => {
      await store.write('library.json', '{}', {
        beforeCommit: async () => {
          entered();
          await blocked;
        },
      });
    });
    await started;
    let flushed = false;
    const flushing = store.flush().then(() => (flushed = true));
    await new Promise((r) => setImmediate(r));
    assert.equal(flushed, false);
    release();
    await transaction;
    await flushing;
    for (const key of [
      '../escape.json',
      '/escape.json',
      'runs/../../escape.json',
      'runs\\escape.json',
    ])
      await assert.rejects(store.read(key));
  });
}
registerStoreContract('JsonStore', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'flowdesk-store-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return new JsonStore(dir);
});

test('domain repositories accept a Store with no filesystem directory and replay durable bindings', async () => {
  const { Repository } = await import('./repository.mjs');
  const { RunRepository } = await import('./run-repository.mjs');
  const { executeEducationalRun } = await import('./educational-executor.mjs');
  const { readFile } = await import('node:fs/promises');
  const { randomUUID } = await import('node:crypto');
  const data = new Map();
  let queue = Promise.resolve();
  const store = {
    async read(k) {
      return data.get(k) ?? null;
    },
    async write(k, v) {
      data.set(k, v);
    },
    async list(prefix) {
      return [...data.keys()].filter((k) => k.startsWith(prefix)).sort();
    },
    exclusive(fn) {
      const result = queue.then(fn);
      queue = result.catch(() => {});
      return result;
    },
    async flush() {
      await queue;
    },
  };
  const fixture = JSON.parse(
    await readFile(new URL('../fixtures/ch12-runs.json', import.meta.url), 'utf8'),
  ).initial;
  const library = new Repository(undefined, { store });
  for (const p of fixture.snapshot.personas) await library.savePersona(p);
  const saved = await library.saveWorkflow({
    ...fixture.snapshot.workflow.draft,
    description: 'Store-backed run purpose',
  });
  const runtime = {
    executor: 'educational-v1',
    admit() {},
    async ready() {},
    execute: executeEducationalRun,
  };
  const first = new RunRepository(library, { runtime });
  const request = {
    submissionId: randomUUID(),
    workflowId: saved.draft.id,
    workflowRevision: saved.revision,
    idea: fixture.snapshot.idea,
  };
  const scope = { workspaceId: 'test-workspace', principalId: 'local-operator', canRun: true };
  const receipt = await first.submit(request, scope);
  const another = new RunRepository(library, {
    runtime: {
      ...runtime,
      execute() {
        throw Error('Replay must not dispatch');
      },
    },
  });
  assert.deepEqual(await another.submit(request, scope), receipt);
  assert.equal(
    (await another.read(receipt.runId)).snapshot.workflow.draft.description,
    saved.draft.description,
  );
  assert.equal(
    JSON.parse(data.get('runs/' + receipt.runId + '.json')).snapshot.workflow.draft.description,
    saved.draft.description,
  );
  assert.equal(data.size, 2);
});
