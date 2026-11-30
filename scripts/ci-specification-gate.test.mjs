import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, cp, rm, readFile, writeFile, mkdir, symlink, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { validateSpecifications } from './spec-validation.mjs';
import {
  captureVerificationSources,
  admitSpecificationReport,
  confirmVerificationSources,
} from './ci-specification-gate.mjs';
const source = fileURLToPath(new URL('../', import.meta.url)),
  reportPath = 'ci-artifacts/specifications.json';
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
  const parent = await mkdtemp(join(tmpdir(), 'flowdesk-ci-gate-test-')),
    root = join(parent, 'flowdesk');
  t.after(() => rm(parent, { recursive: true, force: true }));
  await cp(source, root, {
    recursive: true,
    filter: (p) => !ignored.has(p.slice(source.length).split('/').filter(Boolean)[0]),
  });
  await symlink(join(source, 'node_modules'), join(root, 'node_modules'), 'dir');
  return root;
}
async function saved(root, report) {
  await mkdir(join(root, 'ci-artifacts'), { recursive: true });
  await writeFile(join(root, reportPath), JSON.stringify(report, null, 2) + '\n');
}
async function setup(root) {
  const report = await validateSpecifications(root);
  assert.equal(report.status, 'passed', JSON.stringify(report.diagnostics));
  await saved(root, report);
  const captured = await captureVerificationSources(root);
  return { report, captured };
}
const reject = (root, captured) =>
  assert.rejects(admitSpecificationReport(root, captured), /report admission failed/);
const runner = (root) =>
  spawnSync(process.execPath, [join(root, 'scripts/verify-ci.mjs')], {
    cwd: root,
    encoding: 'utf8',
    timeout: 30000,
  });
async function assertStopped(root, result, childExit) {
  assert.equal(result.status, 1, result.stderr);
  const summary = JSON.parse(await readFile(join(root, 'ci-artifacts/summary.json'), 'utf8'));
  assert.equal(summary.status, 'failed');
  assert.equal(summary.steps.length, 12);
  assert.equal(summary.steps[0].id, 'specifications');
  assert.equal(summary.steps[0].status, 'failed');
  assert.equal(summary.steps[0].exitCode, childExit);
  assert(summary.steps.slice(1).every((s) => s.status === 'not-run'));
  assert((await readFile(join(root, 'ci-artifacts/specifications.log'), 'utf8')).length > 0);
  return summary;
}

test('a complete matching report admits the captured input with no source rewrite', async (t) => {
  const root = await fixture(t),
    { report, captured } = await setup(root),
    a = await admitSpecificationReport(root, captured);
  assert.equal(a.status, 'passed');
  assert.equal(a.inputDigest, report.inputDigest);
  assert.equal(a.profileDigest, report.profileDigest);
  assert.deepEqual(await captureVerificationSources(root), captured);
});
test('missing reports are rejected', async (t) => {
  const root = await fixture(t),
    { captured } = await setup(root);
  await unlink(join(root, reportPath));
  await reject(root, captured);
});
test('malformed and null JSON reports cannot admit input', async (t) => {
  const root = await fixture(t),
    { captured } = await setup(root);
  for (const raw of ['{', 'null']) {
    await writeFile(join(root, reportPath), raw);
    await reject(root, captured);
  }
});
test('report status, scope, diagnostics and identities are compared rather than trusted', async (t) => {
  const root = await fixture(t),
    { report, captured } = await setup(root);
  for (const change of [
    (r) => {
      r.status = 'failed';
    },
    (r) => {
      r.checkedRules = [];
    },
    (r) => {
      r.excludedClaims = [];
    },
    (r) => {
      r.inputDigest = '0'.repeat(64);
    },
    (r) => {
      delete r.profileDigest;
    },
    (r) => {
      r.unexpected = 'field';
    },
    (r) => {
      r.plannedOutputs = [];
    },
  ]) {
    const r = structuredClone(report);
    change(r);
    await saved(root, r);
    await reject(root, captured);
  }
});
test('a forged passed report cannot override fresh invalid specifications', async (t) => {
  const root = await fixture(t);
  await writeFile(join(root, 'specs/broken.yaml'), 'flow: [');
  const report = await validateSpecifications(root);
  assert.equal(report.status, 'failed');
  report.status = 'passed';
  report.diagnostics = [];
  await saved(root, report);
  await reject(root, await captureVerificationSources(root));
});
test('added and removed source inputs invalidate the captured manifest', async (t) => {
  const root = await fixture(t),
    { captured } = await setup(root);
  await writeFile(join(root, 'scripts/added.mjs'), '// new input');
  await reject(root, captured);
  await unlink(join(root, 'scripts/added.mjs'));
  await unlink(join(root, 'docs/specification-validation.md'));
  await reject(root, captured);
});
test('changed implementation bytes reject an otherwise unchanged passed specification report', async (t) => {
  const root = await fixture(t),
    { captured } = await setup(root);
  await writeFile(
    join(root, 'src/app/app.ts'),
    (await readFile(join(root, 'src/app/app.ts'), 'utf8')) + '\n',
  );
  await reject(root, captured);
  await assert.rejects(confirmVerificationSources(root, captured), /bytes changed/);
});
test('source snapshots reject symlinked input files', async (t) => {
  const root = await fixture(t);
  await symlink(join(source, 'scripts/validate-specs.mjs'), join(root, 'scripts/link.mjs'));
  await assert.rejects(captureVerificationSources(root), /snapshot could not be captured/);
});
test('report symlinks are rejected even when their target contains a matching report', async (t) => {
  const root = await fixture(t),
    { captured } = await setup(root);
  const content = await readFile(join(root, reportPath));
  await writeFile(join(root, 'ci-artifacts/other.json'), content);
  await unlink(join(root, reportPath));
  await symlink(join(root, 'ci-artifacts/other.json'), join(root, reportPath));
  await reject(root, captured);
});
test('the real runner stops at invalid input and discards prior artifact success', async (t) => {
  const root = await fixture(t);
  await mkdir(join(root, 'ci-artifacts'));
  await writeFile(join(root, 'ci-artifacts/summary.json'), 'OLD-PASS');
  await writeFile(join(root, 'specs/broken.yaml'), 'flow: [');
  const r = runner(root);
  await assertStopped(root, r, 1);
  const report = JSON.parse(await readFile(join(root, reportPath), 'utf8'));
  assert.equal(report.status, 'failed');
  assert(report.diagnostics.some((d) => d.code === 'yaml.invalid'));
});
test('the real runner rejects zero exit with no report before starting test/build stages', async (t) => {
  const root = await fixture(t);
  await writeFile(
    join(root, 'scripts/validate-specs.mjs'),
    "console.log('Controlled command exits zero without a report');\n",
  );
  const summary = await assertStopped(root, runner(root), 0);
  assert.equal(summary.steps[0].evidenceAccepted, false);
  assert(summary.error.includes('report admission failed'));
});
test('the real runner rejects zero exit with corrupt JSON and retains the admission log', async (t) => {
  const root = await fixture(t);
  await writeFile(
    join(root, 'scripts/validate-specs.mjs'),
    "import {writeFileSync} from 'node:fs';writeFileSync('ci-artifacts/specifications.json','{');console.log('Controlled corrupt report');\n",
  );
  await assertStopped(root, runner(root), 0);
  assert(
    (await readFile(join(root, 'ci-artifacts/specifications.log'), 'utf8')).includes(
      'report admission failed',
    ),
  );
});
test('the real runner rejects a stale passed report after specification input changes', async (t) => {
  const root = await fixture(t),
    report = await validateSpecifications(root);
  assert.equal(report.status, 'passed');
  await mkdir(join(root, 'validation-artifacts'));
  await writeFile(join(root, 'validation-artifacts/stale.json'), JSON.stringify(report));
  await writeFile(join(root, 'specs/broken.yaml'), 'flow: [');
  await writeFile(
    join(root, 'scripts/validate-specs.mjs'),
    "import {readFileSync,writeFileSync} from 'node:fs';writeFileSync('ci-artifacts/specifications.json',readFileSync('validation-artifacts/stale.json'));console.log('Controlled stale report exits zero');\n",
  );
  const summary = await assertStopped(root, runner(root), 0);
  assert.equal(summary.steps[0].evidenceAccepted, false);
});

test('changing either new root delivery declaration invalidates captured source evidence', async (t) => {
  for (const file of ['firebase.json', 'release-profile.json']) {
    const root = await fixture(t),
      { captured } = await setup(root);
    await writeFile(join(root, file), (await readFile(join(root, file), 'utf8')) + '\n');
    await reject(root, captured);
    await assert.rejects(confirmVerificationSources(root, captured), /bytes changed/);
  }
});
