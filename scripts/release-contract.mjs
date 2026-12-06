import { readFile, lstat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual as equal } from 'node:util';
import { z } from 'zod';
import { containedPath, framedDigest, validateSpecifications } from './spec-validation.mjs';
import {
  captureVerificationSources,
  confirmVerificationSources,
} from './ci-specification-gate.mjs';
import { captureBrowserBuild, loadAngularDelivery } from './angular-delivery.mjs';

export const requiredStages = Object.freeze([
  'specifications',
  'spec-tests',
  'format',
  'types',
  'angular',
  'backend',
  'build',
  'browser',
  'desktop-shell',
  'desktop-local',
  'desktop-update',
  'angular-delivery',
  'workflow-evolution',
]);
export const prerequisiteIds = Object.freeze([
  'firebase-project-and-site',
  'cloud-run-ingress',
  'api-routing-and-access',
  'durable-data-and-concurrency',
  'claude-runtime-and-authentication',
  'restart-and-termination',
]);
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const digest = z.string().regex(/^[a-f0-9]{64}$/);
const digestsSchema = z
  .object({
    sourceDigest: digest,
    specificationDigest: digest,
    validationProfileDigest: digest,
    implementationReceiptDigest: digest,
    buildDigest: digest,
    targetDigest: digest,
  })
  .strict();
const readinessSchema = z
  .array(
    z
      .object({
        id: z.enum(prerequisiteIds),
        state: z.enum(['unverified', 'verified']),
      })
      .strict(),
  )
  .refine(
    (xs) =>
      xs.length === prerequisiteIds.length &&
      new Set(xs.map((x) => x.id)).size === prerequisiteIds.length,
  );

// Pure decision over captured facts. Verified facts in unit fixtures are not a
// provisioning API. The CLI only obtains readiness from loadAngularDelivery.
export function decideReleaseCandidate({ identities, blockers, prerequisites }) {
  const reasons = [...blockers];
  if (!digestsSchema.safeParse(identities).success) reasons.push('identities.incomplete');
  const ready = readinessSchema.safeParse(prerequisites);
  if (!ready.success) reasons.push('target.prerequisites-incomplete');
  else
    for (const item of ready.data) {
      if (item.state !== 'verified') reasons.push('target.unverified:' + item.id);
    }
  const complete = [...new Set(reasons)].sort();
  // Never emit fabricated digests for inputs that could not be captured.
  const available = Object.fromEntries(
    Object.entries(identities).filter(
      ([key, value]) => Object.hasOwn(digestsSchema.shape, key) && digest.safeParse(value).success,
    ),
  );
  return {
    ...available,
    status: complete.length ? 'blocked' : 'eligible',
    blockers: complete,
    publicationStatus: 'not-published',
  };
}

const evidencePaths = Object.freeze([
  'ci-artifacts/source-manifest.json',
  'ci-artifacts/summary.json',
  'ci-artifacts/specifications.json',
  'ci-artifacts/angular-delivery/summary.json',
  'ci-artifacts/workflow-evolution/summary.json',
]);
async function readEvidence(root, file) {
  const full = await containedPath(root, file);
  if (!(await lstat(full)).isFile()) throw Error();
  return readFile(full);
}
const fileManifest = z.array(z.object({ path: z.string(), sha256: digest }).strict());
const stageSchema = z.object({
  id: z.string(),
  status: z.literal('passed'),
  exitCode: z.literal(0),
  timedOut: z.literal(false),
  signal: z.null(),
  evidenceAccepted: z.boolean().optional(),
});

export async function qualifyAngularRelease(root) {
  const identities = {},
    blockers = [],
    captured = new Map();
  let source, validation, build, target, manifest, receipt, report, delivery;
  for (const path of evidencePaths) {
    try {
      captured.set(path, await readEvidence(root, path));
    } catch {
      blockers.push('evidence.unavailable:' + path);
    }
  }
  if (captured.size === evidencePaths.length)
    identities.implementationReceiptDigest = framedDigest(
      'flowdesk-release-receipt-v1',
      [...captured].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
    );
  function parse(path) {
    try {
      return JSON.parse(captured.get(path));
    } catch {
      blockers.push('evidence.invalid-json:' + path);
      return undefined;
    }
  }
  manifest = parse(evidencePaths[0]);
  receipt = parse(evidencePaths[1]);
  report = parse(evidencePaths[2]);
  delivery = parse(evidencePaths[3]);
  try {
    source = await captureVerificationSources(root);
    identities.sourceDigest = sha(JSON.stringify(source));
    if (!fileManifest.safeParse(manifest).success || !equal(source, manifest))
      blockers.push('source.identity-mismatch');
  } catch {
    blockers.push('source.unavailable');
  }
  try {
    validation = await validateSpecifications(root);
    if (validation.inputDigest) identities.specificationDigest = validation.inputDigest;
    if (validation.profileDigest) identities.validationProfileDigest = validation.profileDigest;
    if (validation.status !== 'passed' || !equal(validation, report))
      blockers.push('specifications.failed-or-stale');
  } catch {
    blockers.push('specifications.unavailable');
  }
  if (receipt?.status !== 'passed' || receipt?.sourceUnchanged !== true)
    blockers.push('receipt.not-passed');
  const stages = z.array(stageSchema).safeParse(receipt?.steps);
  if (
    !stages.success ||
    !equal(
      stages.data.map((s) => s.id),
      requiredStages,
    )
  )
    blockers.push('receipt.required-stages');
  if (!stages.success || stages.data[0]?.evidenceAccepted !== true)
    blockers.push('receipt.specification-admission');
  if (
    receipt?.sourceManifestSha256 !== identities.sourceDigest ||
    receipt?.specifications?.sourceManifestSha256 !== identities.sourceDigest ||
    !identities.sourceDigest
  )
    blockers.push('receipt.source-mismatch');
  if (
    !validation ||
    receipt?.specifications?.status !== 'passed' ||
    receipt?.specifications?.profile !== validation.profile ||
    receipt?.specifications?.inputDigest !== identities.specificationDigest ||
    receipt?.specifications?.profileDigest !== identities.validationProfileDigest ||
    !equal(receipt?.specifications?.checkedRules, validation.checkedRules)
  )
    blockers.push('receipt.specification-mismatch');
  try {
    const lock = await containedPath(root, 'package-lock.json');
    if (!(await lstat(lock)).isFile() || sha(await readFile(lock)) !== receipt?.lockfileSha256)
      blockers.push('receipt.lock-mismatch');
  } catch {
    blockers.push('receipt.lock-unavailable');
  }
  try {
    build = await captureBrowserBuild(root);
    identities.buildDigest = build.digest;
    if (
      build.digest !== delivery?.buildDigest ||
      !fileManifest.safeParse(delivery?.buildFiles).success ||
      !equal(build.files, delivery.buildFiles)
    )
      blockers.push('build.identity-mismatch');
  } catch {
    blockers.push('build.unavailable');
  }
  try {
    target = await loadAngularDelivery(root);
    identities.targetDigest = target.targetDigest;
    if (
      target.targetDigest !== delivery?.targetDigest ||
      !equal(target.release.prerequisites, delivery?.prerequisites) ||
      !equal(target.release.cloudRunTarget, delivery?.cloudRunTarget)
    )
      blockers.push('target.identity-mismatch');
  } catch {
    blockers.push('target.invalid-or-unavailable');
  }
  const expectedDeliveryChecks = [
    'strict-declaration-and-unverified-target',
    'api-root-subtree-query-and-controlled-post',
    'static-assets-and-spa-navigation',
    'native-angular-api-unavailable-feedback',
    'worker-resource-cache-distinct-from-http-no-store',
    'cached-fresh-page-and-local-route-after-host-stop',
  ];
  if (
    delivery?.status !== 'passed' ||
    delivery?.publicationStatus !== 'not-published' ||
    delivery?.ownedResourcesClosed !== true ||
    !equal(delivery?.checks, expectedDeliveryChecks) ||
    delivery?.modelCalls !== 0 ||
    delivery?.runPostCount !== 0
  )
    blockers.push('delivery.evidence-invalid');
  const evolution = parse(evidencePaths[4]);
  const evolutionChecks = [
    'old-reads-without-rewrite',
    'desktop-restart-and-handoff',
    'description-apply-history-validation',
    'explicit-save-roundtrip',
    'invalid-record-preservation',
    'frozen-old-reader-and-historical-runs',
  ];
  if (
    evolution?.status !== 'passed' ||
    !equal(evolution?.checks, evolutionChecks) ||
    evolution?.sourceManifestSha256 !== identities.sourceDigest ||
    evolution?.buildDigest !== identities.buildDigest ||
    evolution?.targetDigest !== identities.targetDigest ||
    evolution?.ownedResourcesClosed !== true ||
    evolution?.modelCalls !== 0 ||
    evolution?.runPostCount !== 0
  )
    blockers.push('evolution.evidence-invalid');
  // Recheck captured inputs and receipt bytes; this does not acquire a workspace lock.
  try {
    if (source) await confirmVerificationSources(root, source);
    if (build && (await captureBrowserBuild(root)).digest !== build.digest)
      blockers.push('build.changed-during-check');
    if (target && (await loadAngularDelivery(root)).targetDigest !== target.targetDigest)
      blockers.push('target.changed-during-check');
    for (const [path, bytes] of captured)
      if (!(await readEvidence(root, path)).equals(bytes))
        blockers.push('evidence.changed-during-check');
  } catch {
    blockers.push('inputs.changed-or-unavailable');
  }
  return decideReleaseCandidate({
    identities,
    blockers,
    prerequisites: target?.release.prerequisites,
  });
}
