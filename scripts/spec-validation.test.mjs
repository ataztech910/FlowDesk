import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, cp, rm, readFile, writeFile, mkdir, symlink, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { parse, stringify } from 'yaml';
import { validateSpecifications, RULES } from './spec-validation.mjs';
const source = fileURLToPath(new URL('../', import.meta.url));
const profilePath = '.ai/validation/flowdesk-spec-validation-v1.json';
const ignored = new Set([
  'node_modules',
  'dist',
  'ci-artifacts',
  'validation-artifacts',
  'test-results',
  'playwright-report',
  '.git',
  '.angular',
]);
async function fixture(t) {
  const parent = await mkdtemp(join(tmpdir(), 'flowdesk-spec-test-')),
    root = join(parent, 'project');
  t.after(() => rm(parent, { recursive: true, force: true }));
  await cp(source, root, {
    recursive: true,
    filter: (p) => !ignored.has(p.slice(source.length).split('/').filter(Boolean)[0]),
  });
  return root;
}
async function edit(root, file, change) {
  const p = join(root, file),
    x = parse(await readFile(p, 'utf8'));
  change(x);
  await writeFile(p, stringify(x, { aliasDuplicateObjects: false }));
}
async function registry(root, change) {
  const p = join(root, profilePath),
    x = JSON.parse(await readFile(p, 'utf8'));
  change(x);
  await writeFile(p, JSON.stringify(x, null, 2) + '\n');
}
const has = (r, code) => r.diagnostics.some((x) => x.code === code);
const run = (root, ...args) =>
  spawnSync(
    process.execPath,
    [join(source, 'scripts/validate-specs.mjs'), '--root', root, ...args],
    { encoding: 'utf8', timeout: 20000 },
  );
const workspace = 'specs/workspace/flowdesk-angular-workspace.yaml';
const wf = 'specs/interfaces/workflow-editor.yaml';
test('complete installed snapshot passes six bounded rules without source mutation', async (t) => {
  const root = await fixture(t),
    file = join(root, 'specs/flows/verify-workspace-access.yaml'),
    before = await readFile(file);
  const r = await validateSpecifications(root);
  assert.equal(r.status, 'passed', JSON.stringify(r.diagnostics));
  assert.deepEqual(r.checkedRules, RULES);
  assert.equal(r.legacySnapshots.length, 1);
  assert.equal(r.plannedOutputs.length, 3);
  assert.match(r.inputDigest, /^[a-f0-9]{64}$/);
  assert.match(r.profileDigest, /^[a-f0-9]{64}$/);
  assert.deepEqual(await readFile(file), before);
});
test('equal snapshots at different absolute roots have identical identities', async (t) => {
  const a = await fixture(t),
    b = await fixture(t);
  const x = await validateSpecifications(a),
    y = await validateSpecifications(b);
  assert.equal(x.inputDigest, y.inputDigest);
  assert.equal(x.profileDigest, y.profileDigest);
});
test('malformed YAML produces non-secret diagnostics and still checks independent documents', async (t) => {
  const root = await fixture(t),
    secret = 'PRIVATE-SOURCE-VALUE-NEVER-LOG';
  await writeFile(join(root, 'specs/bad.yaml'), 'flow: [ ' + secret);
  await edit(root, wf, (x) => {
    x.interface.triggers[0].flow = 'not-declared';
  });
  const r = await validateSpecifications(root);
  assert.equal(r.status, 'failed');
  assert(has(r, 'yaml.invalid'));
  assert(has(r, 'trigger.flow'));
  assert(!JSON.stringify(r).includes(secret));
});
test('duplicate YAML keys are rejected', async (t) => {
  const root = await fixture(t);
  await writeFile(join(root, 'specs/bad.yaml'), 'flow:\n  id: first\n  id: second\n');
  assert(has(await validateSpecifications(root), 'yaml.invalid'));
});
test('unknown YAML tags are rejected without exposing their payload', async (t) => {
  const root = await fixture(t);
  await writeFile(join(root, 'specs/bad.yaml'), 'flow: !private SECRET-TAG-VALUE\n');
  const r = await validateSpecifications(root);
  assert(has(r, 'yaml.invalid'));
  assert(!JSON.stringify(r).includes('SECRET-TAG-VALUE'));
});
test('cyclic and excessive aliases fail while existing acyclic alias Flows pass', async (t) => {
  const root = await fixture(t);
  await writeFile(join(root, 'specs/bad.yaml'), 'flow: &a\n  id: *a\n');
  assert(has(await validateSpecifications(root), 'yaml.invalid'));
  await writeFile(
    join(root, 'specs/bad.yaml'),
    'flow:\n  id: &a repeated\n  description: [' + Array(102).fill('*a').join(',') + ']\n',
  );
  assert(has(await validateSpecifications(root), 'yaml.invalid'));
});
test('unknown roots and nested declaration fields fail strict shape checking', async (t) => {
  const root = await fixture(t);
  await writeFile(join(root, 'specs/unknown.yaml'), 'mystery:\n  id: x\n');
  await edit(root, wf, (x) => {
    x.interface.actions[0].unknown = 'value';
  });
  const r = await validateSpecifications(root);
  assert(has(r, 'document.root'));
  assert(has(r, 'shape.invalid'));
});
test('duplicate specification kind/ID and nested field identifiers are rejected', async (t) => {
  const root = await fixture(t);
  await writeFile(
    join(root, 'specs/copy.yaml'),
    await readFile(join(root, 'specs/artifacts/agent-persona.yaml')),
  );
  await edit(root, 'specs/artifacts/workflow-draft.yaml', (x) => {
    x.artifact.fields.push(x.artifact.fields[0]);
  });
  assert(has(await validateSpecifications(root), 'identifier.duplicate'));
});
test('semver checks reject malformed explicit versions and accept declared optional omission', async (t) => {
  const root = await fixture(t);
  await edit(root, 'specs/artifacts/agent-persona.yaml', (x) => {
    delete x.artifact.version;
  });
  assert.equal((await validateSpecifications(root)).status, 'passed');
  await edit(root, 'specs/artifacts/agent-persona.yaml', (x) => {
    x.artifact.version = '01.2.3';
  });
  assert(has(await validateSpecifications(root), 'shape.invalid'));
});
test('Artifact array-item references resolve and nonexistent paths fail', async (t) => {
  const root = await fixture(t);
  assert.equal((await validateSpecifications(root)).status, 'passed');
  await edit(root, 'specs/artifacts/workflow-editing-frame.yaml', (x) => {
    x.artifact.fields.find((f) => f.name === 'selectedNodeId').references.field = 'nodes.absent';
  });
  assert(has(await validateSpecifications(root), 'artifact.reference'));
});
test('empty enums and arrays without item declarations fail', async (t) => {
  const root = await fixture(t);
  await writeFile(
    join(root, 'specs/invalid-artifact.yaml'),
    stringify({
      artifact: {
        id: 'invalid-test',
        description: 'Invalid declared shapes.',
        fields: [
          { name: 'one', type: 'enum', values: [] },
          { name: 'two', type: 'array' },
        ],
      },
    }),
  );
  assert(has(await validateSpecifications(root), 'shape.invalid'));
});
test('enabled Flow cycles and missing token sources cannot be accepted', async (t) => {
  const root = await fixture(t);
  await writeFile(
    join(root, 'specs/cycle.yaml'),
    stringify({
      flow: {
        id: 'cycle-test',
        description: 'Cycle fixture.',
        inputs: [],
        outputs: ['a'],
        steps: [
          { id: 'one', requires: ['b'], provides: ['a'] },
          { id: 'two', requires: ['a'], provides: ['b'] },
        ],
      },
    }),
  );
  const r = await validateSpecifications(root);
  assert(has(r, 'flow.unreachable'));
  assert(has(r, 'flow.output'));
});
test('disabled producers and duplicate enabled producers are rejected', async (t) => {
  const root = await fixture(t);
  await edit(root, 'specs/flows/load-tasks.yaml', (x) => {
    x.flow.steps[0].enabled = false;
  });
  assert(has(await validateSpecifications(root), 'flow.unreachable'));
  await edit(root, 'specs/flows/load-tasks.yaml', (x) => {
    x.flow.steps[0].enabled = true;
    x.flow.steps[1].provides = x.flow.steps[0].provides;
  });
  assert(has(await validateSpecifications(root), 'flow.producer'));
});
test('Flow dependencies are evaluated independently of document order', async (t) => {
  const root = await fixture(t);
  await edit(root, 'specs/flows/load-tasks.yaml', (x) => {
    x.flow.steps.reverse();
  });
  assert.equal((await validateSpecifications(root)).status, 'passed');
});
test('critical Flow steps cannot warn and continue', async (t) => {
  const root = await fixture(t);
  await edit(root, 'specs/flows/load-tasks.yaml', (x) => {
    x.flow.steps[0].onError = 'warn';
  });
  assert(has(await validateSpecifications(root), 'flow.critical'));
});
test('triggers require current actions, Flows and exact input names', async (t) => {
  const root = await fixture(t);
  await edit(root, wf, (x) => {
    x.interface.triggers[0].action = 'missing-action';
    x.interface.triggers[0].inputs = { unexpected: 'action.absent' };
  });
  const r = await validateSpecifications(root);
  assert(has(r, 'trigger.action'));
  assert(has(r, 'trigger.inputs'));
  assert(has(r, 'trigger.source'));
});
test('context mappings are explicitly scoped to their Interface', async (t) => {
  const root = await fixture(t);
  await edit(root, 'specs/interfaces/desktop-local-workspace.yaml', (x) => {
    x.interface.triggers[0].inputs.recordKey = 'context.editingSession';
  });
  assert(has(await validateSpecifications(root), 'trigger.source'));
});
test('Behavior contract and non-contract boundaries both require reference resolution', async (t) => {
  const root = await fixture(t);
  await edit(root, 'specs/behaviors/specification-validation-acceptance.yaml', (x) => {
    x.behavior.covers.push(
      { kind: 'flow', ref: 'absent-flow' },
      { kind: 'route', ref: '/absent-route' },
    );
  });
  const r = await validateSpecifications(root);
  assert.equal(r.diagnostics.filter((x) => x.code === 'behavior.coverage').length, 2);
});
test('current outputs must exist while missing planned files are recorded', async (t) => {
  const root = await fixture(t);
  await unlink(join(root, 'src/app/app.ts'));
  assert(has(await validateSpecifications(root), 'workspace.output'));
  await writeFile(join(root, 'src/app/app.ts'), '// restored fixture only');
  await edit(root, workspace, (x) => {
    x.workspace.structure.push({
      path: 'future/output.mjs',
      generated_from: { kind: 'flow', ref: 'specs/flows/load-tasks.yaml' },
      generate_with: 'verification-module',
      status: 'planned',
      depends_on: ['future/prerequisite.md'],
    });
  });
  const r = await validateSpecifications(root);
  assert.equal(r.status, 'passed');
  assert(r.plannedOutputs.includes('future/output.mjs'));
  assert(r.plannedPrerequisites.includes('future/prerequisite.md'));
});
test('planned output owners may remain unresolved but cannot be reported as ready', async (t) => {
  const root = await fixture(t);
  await edit(root, workspace, (x) => {
    x.workspace.structure.push({
      path: 'future/output.mjs',
      generated_from: { kind: 'flow', ref: 'specs/flows/future.yaml' },
      generate_with: 'verification-module',
      status: 'planned',
    });
  });
  const r = await validateSpecifications(root);
  assert.equal(r.status, 'passed');
  assert(r.plannedPrerequisites.includes('specs/flows/future.yaml'));
});
test('duplicate or escaping Workspace paths fail even when planned', async (t) => {
  const root = await fixture(t);
  await edit(root, workspace, (x) => {
    x.workspace.structure.push(
      { ...x.workspace.structure[0], status: 'planned' },
      { ...x.workspace.structure[0], path: '../outside.txt', status: 'planned' },
    );
  });
  const r = await validateSpecifications(root);
  assert(has(r, 'identifier.duplicate'));
  assert(has(r, 'path.unsafe'));
});
test('Workspace source kind and strategy ownership must match declarations', async (t) => {
  const root = await fixture(t);
  await edit(root, workspace, (x) => {
    x.workspace.structure[0].generated_from.kind = 'flow';
    x.workspace.structure[0].generate_with = 'node-test';
  });
  const r = await validateSpecifications(root);
  assert(has(r, 'workspace.owner'));
  assert(has(r, 'workspace.strategy'));
});
test('unknown Policy actions and wrong profile values fail', async (t) => {
  const root = await fixture(t);
  await edit(root, 'specs/policies/require-specification-validation.yaml', (x) => {
    x.policy.action.type = 'require-validaton';
  });
  assert(has(await validateSpecifications(root), 'shape.invalid'));
  await edit(root, 'specs/policies/require-specification-validation.yaml', (x) => {
    x.policy.action = { type: 'require-validation', profile: 'unknown' };
  });
  assert(has(await validateSpecifications(root), 'shape.invalid'));
});
test('Policy target compatibility and numerical limits are enforced', async (t) => {
  const root = await fixture(t);
  await edit(root, 'specs/policies/cache-task-dashboard-data.yaml', (x) => {
    x.policy.applies_to = { kind: 'flow', name: 'load-tasks' };
  });
  assert(has(await validateSpecifications(root), 'policy.compatibility'));
  await edit(root, 'specs/policies/bound-workflow-result-retry.yaml', (x) => {
    x.policy.action.max_attempts = 0;
  });
  assert(has(await validateSpecifications(root), 'shape.invalid'));
});
test('registry cannot silently remove rules, exclusions or known strategy ownership', async (t) => {
  const root = await fixture(t);
  await registry(root, (x) => {
    x.checkedRules = x.checkedRules.slice(1);
  });
  let r = await validateSpecifications(root);
  assert(has(r, 'profile.invalid'));
  assert.equal(r.inputDigest, undefined);
  await cp(join(source, profilePath), join(root, profilePath));
  await registry(root, (x) => {
    x.additionalWorkspaceStrategies['node-test'] = ['flow'];
  });
  assert(has(await validateSpecifications(root), 'profile.invalid'));
});
test('changed profile bytes and changed specification bytes invalidate their respective digests', async (t) => {
  const root = await fixture(t);
  const a = await validateSpecifications(root);
  await writeFile(
    join(root, '.ai/dsl/flow.md'),
    (await readFile(join(root, '.ai/dsl/flow.md'), 'utf8')) + '\n',
  );
  const b = await validateSpecifications(root);
  assert.notEqual(a.profileDigest, b.profileDigest);
  assert.notEqual(a.inputDigest, b.inputDigest);
  await writeFile(
    join(root, 'specs/flows/load-tasks.yaml'),
    (await readFile(join(root, 'specs/flows/load-tasks.yaml'), 'utf8')) + '\n',
  );
  const c = await validateSpecifications(root);
  assert.equal(b.profileDigest, c.profileDigest);
  assert.notEqual(b.inputDigest, c.inputDigest);
});
test('missing required profile sources fail without a complete identity', async (t) => {
  const root = await fixture(t);
  await unlink(join(root, '.ai/dsl/flow.md'));
  const r = await validateSpecifications(root);
  assert.equal(r.status, 'failed');
  assert(has(r, 'input.unavailable'));
  assert.equal(r.profileDigest, undefined);
  assert.equal(r.inputDigest, undefined);
});
test('symlinked specification inputs and Workspace references are rejected', async (t) => {
  const root = await fixture(t);
  await symlink(join(source, 'specs/flows/load-tasks.yaml'), join(root, 'specs/link.yaml'));
  assert(has(await validateSpecifications(root), 'input.unavailable'));
  await unlink(join(root, 'specs/link.yaml'));
  await symlink(join(source, 'src/app/app.ts'), join(root, 'linked-source.ts'));
  await edit(root, workspace, (x) => {
    (x.workspace.structure[0].depends_on ??= []).push('linked-source.ts');
  });
  assert(has(await validateSpecifications(root), 'path.unsafe'));
});
test('pinned historical snapshot cannot change under a general compatibility exception', async (t) => {
  const root = await fixture(t);
  await writeFile(
    join(root, 'specs/dashboard.interface.yaml'),
    (await readFile(join(root, 'specs/dashboard.interface.yaml'), 'utf8')) + '\n',
  );
  assert(has(await validateSpecifications(root), 'legacy.changed'));
});
test('CLI exit and retained report agree for passed and failed input', async (t) => {
  const root = await fixture(t);
  let x = run(root);
  assert.equal(x.status, 0, x.stderr);
  assert.equal(
    JSON.parse(await readFile(join(root, 'validation-artifacts/specifications.json'))).status,
    'passed',
  );
  await writeFile(join(root, 'specs/bad.yaml'), 'flow: [');
  x = run(root);
  assert.equal(x.status, 1);
  const r = JSON.parse(await readFile(join(root, 'validation-artifacts/specifications.json')));
  assert.equal(r.status, 'failed');
  assert(has(r, 'yaml.invalid'));
});
test('CLI rejects source report paths and symlinked destinations without modifying source', async (t) => {
  const root = await fixture(t),
    file = join(root, 'specs/flows/load-tasks.yaml'),
    before = await readFile(file);
  assert.equal(run(root, '--report', 'specs/flows/load-tasks.yaml').status, 1);
  await symlink(join(root, 'specs'), join(root, 'validation-artifacts'));
  assert.equal(run(root, '--report', 'validation-artifacts/forbidden.json').status, 1);
  assert.deepEqual(await readFile(file), before);
});
test('report-write failure returns one on stderr without claiming success', async (t) => {
  const root = await fixture(t);
  await writeFile(join(root, 'validation-artifacts'), 'not a directory');
  const x = run(root);
  assert.equal(x.status, 1);
  assert(x.stderr.includes('report write failure'));
  assert(!x.stdout.includes('passed'));
});

test('prototype property spellings are unknown strategies, not inherited vocabulary', async (t) => {
  const root = await fixture(t);
  await edit(root, workspace, (x) => {
    x.workspace.structure[0].generate_with = 'toString';
  });
  assert(has(await validateSpecifications(root), 'workspace.strategy'));
});
