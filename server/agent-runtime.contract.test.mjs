import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdtemp, writeFile, rm, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { withAgentRuntime } from './agent-runtime.mjs';
import { executeIsolatedRun } from './isolated-executor.mjs';
import { runAgentProcess } from './adk-process.mjs';
const fixtures = JSON.parse(
  await readFile(new URL('../fixtures/ch12-runs.json', import.meta.url), 'utf8'),
);
test('AgentRuntime returns domain output without mutating capture; cancellation settles an owned worker', async (t) => {
  const runtime = withAgentRuntime({
    executor: 'educational-v1',
    admit() {},
    async ready() {},
    execute: executeIsolatedRun,
  });
  const input = structuredClone(fixtures.initial),
    before = structuredClone(input);
  const handle = runtime.start(input);
  assert.equal(handle.status, 'running');
  const result = await handle.result;
  assert.equal(result.status, 'completed');
  assert.equal(handle.status, 'completed');
  assert.deepEqual(input, before);
  const dir = await mkdtemp(join(tmpdir(), 'flowdesk-runtime-contract-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const worker = join(dir, 'waiting.mjs');
  await writeFile(worker, 'setInterval(()=>{},1000);');
  const owned = runtime.start(input, (run, { signal }) =>
    executeIsolatedRun(run, { signal, workerURL: pathToFileURL(worker) }),
  );
  await new Promise((r) => setTimeout(r, 50));
  await owned.cancel();
  await assert.rejects(owned.result);
  assert.equal(owned.status, 'cancelled');
});
test('API-key completion uses the real ADK/Kitana API transport under a controlled HTTP response', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'flowdesk-api-contract-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const host = join(dir, 'api-host.mjs');
  const module = new URL('./adk-process.mjs', import.meta.url).href;
  await writeFile(
    host,
    `globalThis.fetch=async(input,init)=>{const u=new URL(typeof input==='string'?input:input.url);if(u.hostname!=='api.anthropic.com'||u.pathname!=='/v1/messages')throw Error('Unexpected transport');return new Response(JSON.stringify({id:'controlled-message',type:'message',role:'assistant',model:'controlled-anthropic-model',content:[{type:'text',text:JSON.stringify({steps:['One','Two']})}],stop_reason:'end_turn',stop_sequence:null,usage:{input_tokens:1,output_tokens:1}}),{status:200,headers:{'content-type':'application/json'}});};await import(${JSON.stringify(module)});`,
  );
  const output = await runAgentProcess(
    { name: 'Analyst', instruction: 'Return a JSON plan.', input: { idea: 'controlled' } },
    { transport: 'api-key', apiKey: 'controlled-non-secret-fixture', environment: {} },
    { hostURL: pathToFileURL(host), timeoutMs: 10000 },
  );
  assert.deepEqual(JSON.parse(output.text), { steps: ['One', 'Two'] });
  assert.deepEqual(output.reportedModels, ['controlled-anthropic-model']);
});
test('cancellation settles the API host process and deletes its temporary directory', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'flowdesk-api-cancel-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const host = join(dir, 'waiting.mjs'),
    note = join(dir, 'owner.json');
  await writeFile(
    host,
    `import{writeFileSync}from'node:fs';process.on('SIGTERM',()=>{});process.once('message',()=>{writeFileSync(${JSON.stringify(note)},JSON.stringify({pid:process.pid,cwd:process.cwd()}));setInterval(()=>{},1000);});`,
  );
  const controller = new AbortController();
  const result = runAgentProcess(
    {},
    { transport: 'api-key', apiKey: 'controlled-non-secret-fixture', environment: {} },
    {
      hostURL: pathToFileURL(host),
      signal: controller.signal,
      timeoutMs: 10000,
      graceMs: 50,
      settlementMs: 500,
    },
  );
  const rejected = assert.rejects(result, (e) => e.name === 'AbortError');
  let owner;
  for (let i = 0; i < 100; i++) {
    try {
      owner = JSON.parse(await readFile(note, 'utf8'));
      break;
    } catch {
      await new Promise((r) => setTimeout(r, 20));
    }
  }
  assert(owner);
  controller.abort();
  await rejected;
  assert.throws(() => process.kill(owner.pid, 0));
  await assert.rejects(access(owner.cwd));
});
