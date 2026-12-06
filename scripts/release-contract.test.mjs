import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, cp, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { captureVerificationSources } from './ci-specification-gate.mjs';
import { validateSpecifications } from './spec-validation.mjs';
import { captureBrowserBuild, loadAngularDelivery } from './angular-delivery.mjs';
import {
  decideReleaseCandidate,
  qualifyAngularRelease,
  prerequisiteIds,
  requiredStages,
} from './release-contract.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const sha = (b) => createHash('sha256').update(b).digest('hex');
const put = async (r, p, v) => {
  await mkdir(dirname(join(r, p)), { recursive: true });
  await writeFile(join(r, p), JSON.stringify(v, null, 2) + '\n');
};
const get = async (r, p) => JSON.parse(await readFile(join(r, p), 'utf8'));
const readyFacts = () => ({
  identities: Object.fromEntries(
    [
      'sourceDigest',
      'specificationDigest',
      'validationProfileDigest',
      'implementationReceiptDigest',
      'buildDigest',
      'targetDigest',
    ].map((k) => [k, 'a'.repeat(64)]),
  ),
  blockers: [],
  prerequisites: prerequisiteIds.map((id) => ({ id, state: 'verified' })),
});
// Explicit synthetic evidence: these fixtures do not claim to run CI or establish
// cloud readiness. File/receipt rejection is exercised against coherent inputs.
async function fixture(t) {
  const r = await mkdtemp(join(tmpdir(), 'flowdesk-release-unit-'));
  t.after(() => rm(r, { recursive: true, force: true }));
  for (const entry of await captureVerificationSources(root)) {
    await mkdir(dirname(join(r, entry.path)), { recursive: true });
    await cp(join(root, entry.path), join(r, entry.path));
  }
  await mkdir(join(r, 'dist/flowdesk/browser'), { recursive: true });
  await writeFile(join(r, 'dist/flowdesk/browser/index.html'), '<h1>Synthetic build fixture</h1>');
  await put(r, 'dist/flowdesk/browser/ngsw.json', { fixture: true });
  const sources = await captureVerificationSources(r),
    sourceDigest = sha(JSON.stringify(sources));
  const validation = await validateSpecifications(r);
  assert.equal(validation.status, 'passed');
  const build = await captureBrowserBuild(r),
    target = await loadAngularDelivery(r);
  await put(r, 'ci-artifacts/source-manifest.json', sources);
  await put(r, 'ci-artifacts/specifications.json', validation);
  await put(r, 'ci-artifacts/summary.json', {
    status: 'passed',
    sourceUnchanged: true,
    sourceManifestSha256: sourceDigest,
    lockfileSha256: sha(await readFile(join(r, 'package-lock.json'))),
    steps: requiredStages.map((id) => ({
      id,
      status: 'passed',
      exitCode: 0,
      signal: null,
      timedOut: false,
      ...(id === 'specifications' ? { evidenceAccepted: true } : {}),
    })),
    specifications: {
      status: 'passed',
      profile: validation.profile,
      inputDigest: validation.inputDigest,
      profileDigest: validation.profileDigest,
      checkedRules: validation.checkedRules,
      sourceManifestSha256: sourceDigest,
    },
  });
  await put(r, 'ci-artifacts/angular-delivery/summary.json', {
    status: 'passed',
    publicationStatus: 'not-published',
    ownedResourcesClosed: true,
    buildDigest: build.digest,
    buildFiles: build.files,
    targetDigest: target.targetDigest,
    prerequisites: target.release.prerequisites,
    cloudRunTarget: target.release.cloudRunTarget,
    checks: [
      'strict-declaration-and-unverified-target',
      'api-root-subtree-query-and-controlled-post',
      'static-assets-and-spa-navigation',
      'native-angular-api-unavailable-feedback',
      'worker-resource-cache-distinct-from-http-no-store',
      'cached-fresh-page-and-local-route-after-host-stop',
    ],
    modelCalls: 0,
    runPostCount: 0,
  });
  await put(r, 'ci-artifacts/workflow-evolution/summary.json', {
    status: 'passed',
    sourceManifestSha256: sourceDigest,
    buildDigest: build.digest,
    targetDigest: target.targetDigest,
    ownedResourcesClosed: true,
    modelCalls: 0,
    runPostCount: 0,
    checks: [
      'old-reads-without-rewrite',
      'desktop-restart-and-handoff',
      'description-apply-history-validation',
      'explicit-save-roundtrip',
      'invalid-record-preservation',
      'frozen-old-reader-and-historical-runs',
    ],
  });
  return r;
}
const cli = (r, args = []) =>
  spawnSync(process.execPath, [join(root, 'scripts/qualify-release.mjs'), '--root', r, ...args], {
    encoding: 'utf8',
    timeout: 30000,
  });

test('explicit verified facts yield eligible, always not-published', () => {
  const facts = readyFacts(),
    result = decideReleaseCandidate(facts);
  assert.equal(result.status, 'eligible');
  assert.deepEqual(result.blockers, []);
  assert.equal(result.publicationStatus, 'not-published');
  assert.deepEqual(facts, readyFacts());
});
test('an identity failure changes synthetic eligible to blocked', () => {
  const facts = readyFacts();
  facts.blockers.push('build.identity-mismatch');
  assert.equal(decideReleaseCandidate(facts).status, 'blocked');
});
test('eligible requires all six identities; invalid values are omitted', () => {
  for (const key of Object.keys(readyFacts().identities)) {
    const facts = readyFacts();
    facts.identities[key] = '';
    const result = decideReleaseCandidate(facts);
    assert.equal(result.status, 'blocked');
    assert(!Object.hasOwn(result, key));
  }
});
test('missing, duplicate or unverified prerequisites block the pure decision', () => {
  for (const change of [
    (xs) => xs.pop(),
    (xs) => {
      xs[0] = xs[1];
    },
    (xs) => {
      xs[0].state = 'unverified';
    },
  ]) {
    const facts = readyFacts();
    change(facts.prerequisites);
    assert.equal(decideReleaseCandidate(facts).status, 'blocked');
  }
});
test('real strict profile stays blocked by exactly six prerequisites', async (t) => {
  const r = await fixture(t),
    result = await qualifyAngularRelease(r);
  assert.equal(result.status, 'blocked');
  assert.equal(result.blockers.length, 6);
  assert(result.blockers.every((b) => b.startsWith('target.unverified:')));
  assert.equal(Object.keys(result).length, 9);
});
for (const [path, blocker] of [
  ['src/index.html', 'source.identity-mismatch'],
  ['specs/flows/qualify-angular-release.yaml', 'specifications.failed-or-stale'],
  ['package-lock.json', 'receipt.lock-mismatch'],
  ['dist/flowdesk/browser/index.html', 'build.identity-mismatch'],
  ['dist/flowdesk/browser/ngsw.json', 'build.identity-mismatch'],
  ['firebase.json', 'target.identity-mismatch'],
])
  test('changed bytes rejected: ' + path, async (t) => {
    const r = await fixture(t);
    await writeFile(join(r, path), (await readFile(join(r, path))) + '\n');
    assert((await qualifyAngularRelease(r)).blockers.includes(blocker));
  });
for (const [name, change] of [
  [
    'failed',
    (r) => {
      r.steps[4].status = 'failed';
      r.steps[4].exitCode = 1;
    },
  ],
  [
    'not-run',
    (r) => {
      r.steps[4].status = 'not-run';
    },
  ],
  [
    'missing',
    (r) => {
      r.steps.splice(4, 1);
    },
  ],
  [
    'duplicate',
    (r) => {
      r.steps.push(r.steps[4]);
    },
  ],
  [
    'timeout',
    (r) => {
      r.steps[4].timedOut = true;
    },
  ],
  [
    'unadmitted',
    (r) => {
      r.steps[0].evidenceAccepted = false;
    },
  ],
])
  test('receipt rejects required stage: ' + name, async (t) => {
    const r = await fixture(t),
      receipt = await get(r, 'ci-artifacts/summary.json');
    change(receipt);
    await put(r, 'ci-artifacts/summary.json', receipt);
    assert(
      (await qualifyAngularRelease(r)).blockers.includes(
        name === 'unadmitted' ? 'receipt.specification-admission' : 'receipt.required-stages',
      ),
    );
  });
test('stale passed specification report rejected', async (t) => {
  const r = await fixture(t),
    report = await get(r, 'ci-artifacts/specifications.json');
  report.inputDigest = '0'.repeat(64);
  await put(r, 'ci-artifacts/specifications.json', report);
  assert((await qualifyAngularRelease(r)).blockers.includes('specifications.failed-or-stale'));
});
test('missing evidence omits receipt identity and missing build omits build identity', async (t) => {
  const r = await fixture(t);
  await rm(join(r, 'ci-artifacts/summary.json'));
  await rm(join(r, 'dist'), { recursive: true });
  const result = await qualifyAngularRelease(r);
  assert(!Object.hasOwn(result, 'implementationReceiptDigest'));
  assert(!Object.hasOwn(result, 'buildDigest'));
  assert.equal(result.status, 'blocked');
});
test('changed receipt attachment changes composite receipt identity', async (t) => {
  const r = await fixture(t),
    before = await qualifyAngularRelease(r);
  const p = join(r, 'ci-artifacts/angular-delivery/summary.json');
  await writeFile(p, (await readFile(p)) + '\n');
  const after = await qualifyAngularRelease(r);
  assert.notEqual(before.implementationReceiptDigest, after.implementationReceiptDigest);
  assert.deepEqual(before.blockers, after.blockers);
});
test('strict target cannot self-upgrade readiness', async (t) => {
  const r = await fixture(t),
    profile = await get(r, 'release-profile.json');
  profile.prerequisites[0].state = 'verified';
  await put(r, 'release-profile.json', profile);
  assert((await qualifyAngularRelease(r)).blockers.includes('target.invalid-or-unavailable'));
});
test('symlink evidence is rejected, without reading its target', async (t) => {
  const r = await fixture(t),
    p = join(r, 'ci-artifacts/summary.json');
  await rm(p);
  await symlink(join(r, 'package.json'), p);
  assert(
    (await qualifyAngularRelease(r)).blockers.includes(
      'evidence.unavailable:ci-artifacts/summary.json',
    ),
  );
});
test('CLI writes blocked candidate and returns one', async (t) => {
  const r = await fixture(t),
    result = cli(r);
  assert.equal(result.status, 1);
  assert.match(result.stdout, /blocked/);
  const candidate = await get(r, 'release-artifacts/candidate.json');
  assert.equal(candidate.publicationStatus, 'not-published');
  assert.equal(candidate.blockers.length, 6);
});
test('corrupt JSON is blocked and raw secret input is absent from diagnostics', async (t) => {
  const r = await fixture(t);
  await writeFile(join(r, 'ci-artifacts/summary.json'), '{"secret":"fixture-sensitive-value');
  const result = cli(r);
  assert.equal(result.status, 1);
  assert(!(result.stdout + result.stderr).includes('fixture-sensitive-value'));
  assert(
    (await get(r, 'release-artifacts/candidate.json')).blockers.includes(
      'evidence.invalid-json:ci-artifacts/summary.json',
    ),
  );
});
test('report write failure returns one without an eligible message', async (t) => {
  const r = await fixture(t);
  await writeFile(join(r, 'release-artifacts'), 'not a directory');
  const result = cli(r);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /report write failure/);
  assert(!result.stdout.includes('eligible'));
});
test('CLI rejects escaping or symbolic report paths and readiness overrides', async (t) => {
  const r = await fixture(t);
  for (const args of [
    ['--report', 'specs/overwrite.json'],
    ['--report', 'release-artifacts/../overwrite.json'],
    ['--ready', 'true'],
  ])
    assert.equal(cli(r, args).status, 1);
  await symlink(join(r, 'ci-artifacts'), join(r, 'release-artifacts'));
  assert.equal(cli(r).status, 1);
});

test('missing evolution evidence prevents a complete release receipt', async (t) => {
  const r = await fixture(t);
  await rm(join(r, 'ci-artifacts/workflow-evolution/summary.json'));
  const candidate = await qualifyAngularRelease(r);
  assert(candidate.blockers.includes('evolution.evidence-invalid'));
  assert(!Object.hasOwn(candidate, 'implementationReceiptDigest'));
});
test('stale evolution build identity is rejected even with a passing stage', async (t) => {
  const r = await fixture(t),
    e = await get(r, 'ci-artifacts/workflow-evolution/summary.json');
  e.buildDigest = '0'.repeat(64);
  await put(r, 'ci-artifacts/workflow-evolution/summary.json', e);
  assert((await qualifyAngularRelease(r)).blockers.includes('evolution.evidence-invalid'));
});
