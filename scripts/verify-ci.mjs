// Repository verification command. A passing summary requires every declared check.
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { readFile, readdir, rm, mkdir, writeFile, appendFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  captureVerificationSources,
  admitSpecificationReport,
  confirmVerificationSources,
} from './ci-specification-gate.mjs';
const root = fileURLToPath(new URL('../', import.meta.url));
const output = join(root, 'ci-artifacts');
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const expectedScenarios = [
  'approved-saved-result',
  'revision-saved-result',
  'recorded-node-failure',
  'invalid-connection-preserves-draft',
  'invalid-persona-preserves-library',
  'restore-scoped-applied-draft',
];
const commands = [
  {
    id: 'specifications',
    args: ['scripts/validate-specs.mjs', '--report', 'ci-artifacts/specifications.json'],
    timeoutMs: 30000,
  },
  {
    id: 'spec-tests',
    args: [
      '--test',
      '--test-concurrency=1',
      'scripts/spec-validation.test.mjs',
      'scripts/ci-specification-gate.test.mjs',
      'scripts/angular-delivery.test.mjs',
      'scripts/release-contract.test.mjs',
    ],
    timeoutMs: 90000,
  },
  {
    id: 'format',
    args: [
      'node_modules/prettier/bin/prettier.cjs',
      '--check',
      'server/store.mjs',
      'server/json-store.mjs',
      'server/agent-runtime.mjs',
      'server/backend-config.mjs',
      'server/lifecycle.mjs',
      'server/store.contract.test.mjs',
      'server/agent-runtime.contract.test.mjs',
      'server/backend-config.test.mjs',
      'server/lifecycle.test.mjs',
      'server/repository.mjs',
      'server/run-repository.mjs',
      'server/runtime-configuration.mjs',
      'server/adk-process.mjs',
      'server/adk-runtime.mjs',
      'server/isolated-executor.mjs',
      'server/server.mjs',
      'specs/flows/operate-portable-backend.yaml',
      'specs/behaviors/backend-portability.yaml',
      '.ai/contracts/ch18-backend-portability.md',
      '.ai/dsl/policy-ch18-portability.md',
      'src/app/workflow-editor/state/workflow-editing-transitions.ts',
      'src/app/workflow-editor/workflow-draft.schema.ts',
      'scripts/verify-workflow-evolution.mjs',
      'server/contracts.mjs',
      'server/persistence.test.mjs',
      'server/runs.test.mjs',
      '.ai/contracts/ch19-workflow-description.md',
      'src/app/workflow-editor/workflow-description.schema.ts',
      'src/app/workflow-editor/state/apply-workflow-description.ts',
      'src/app/workflow-editor/state/workflow-description.spec.ts',
      'specs/artifacts/desktop-local-draft.yaml',
      'specs/artifacts/saved-workflow.yaml',
      'specs/artifacts/workflow-draft-recovery.yaml',
      'specs/artifacts/workflow-draft.yaml',
      'specs/artifacts/workflow-editing-frame.yaml',
      'specs/artifacts/workflow-library.yaml',
      'specs/artifacts/workflow-run.yaml',
      'specs/flows/apply-workflow-description.yaml',
      'specs/flows/apply-workflow-edit.yaml',
      'specs/behaviors/workflow-description-evolution.yaml',
      'specs/interfaces/workflow-editor.yaml',
      'specs/interfaces/desktop-local-workspace.yaml',

      'scripts/qualify-release.mjs',
      'scripts/release-contract.mjs',
      'scripts/release-contract.test.mjs',
      'docs/release-qualification.md',
      'specs/artifacts/angular-release-candidate.yaml',
      'specs/flows/qualify-angular-release.yaml',
      'specs/policies/require-angular-release-evidence.yaml',
      'specs/behaviors/angular-release-acceptance.yaml',
      'package.json',
      'package-lock.json',
      'firebase.json',
      'release-profile.json',
      'scripts/angular-delivery.mjs',
      'scripts/angular-delivery.test.mjs',
      'scripts/verify-angular-delivery.mjs',
      'docs/release-delivery.md',
      '.ai/contracts/ch18-angular-delivery.md',
      'specs/flows/rehearse-angular-delivery.yaml',
      'specs/behaviors/angular-delivery-acceptance.yaml',
      'specs/policies/preserve-angular-delivery-boundaries.yaml',
      'angular.json',
      'ngsw-config.json',
      'public/manifest.webmanifest',
      'src/app/app.config.ts',
      'src/index.html',
      'scripts/serve-desktop.mjs',
      'scripts/verify-desktop-shell.mjs',
      'scripts/verify-desktop-local.mjs',
      'scripts/verify-desktop-update.mjs',
      'src/app/app.ts',
      'src/app/desktop-pwa',
      'src/app/app.routes.ts',
      'src/app/workspace-access/workspace-access.ts',
      'src/app/workspace-access/workspace-access-page.ts',
      'src/app/workflow-editor/state/workflow-editor-state.ts',
      'src/app/workflow-editor/workflow-editor.ts',
      'src/app/workflow-editor/workflow-editor.html',
      'src/app/workflow-editor/workflow-editor.scss',
      'src/app/workflow-editor/workflow-editor.spec.ts',
      'docs/desktop-pwa.md',
      '.github/workflows/verification.yml',
      'scripts/verify-ci.mjs',
      'scripts/validate-specs.mjs',
      'scripts/spec-validation.mjs',
      'scripts/spec-validation.test.mjs',
      'scripts/ci-specification-gate.mjs',
      'scripts/ci-specification-gate.test.mjs',
      'docs/specification-validation.md',
      'specs/flows/verify-specification-ci-evidence.yaml',
      'specs/behaviors/specification-ci-acceptance.yaml',
      'specs/workspace/flowdesk-angular-workspace.yaml',
      'docs/verification-ci.md',
      'playwright.config.ts',
      'e2e/fixtures.ts',
      'e2e/server.mjs',
      'e2e/workflow-regression.spec.ts',
      'e2e/tsconfig.json',
      'scripts/test-angular.mjs',
      'scripts/verify-adk-live.mjs',
      'server/adk-process.mjs',
      'server/adk-runtime.mjs',
      'server/adk-runtime.test.mjs',
      'server/runtime-configuration.mjs',
      'docs/adk-runtime.md',
      'src/app/workflow-editor/runs/adk-run-contracts.spec.ts',
    ],
    timeoutMs: 30000,
  },
  {
    id: 'types',
    args: ['node_modules/typescript/bin/tsc', '-p', 'e2e/tsconfig.json'],
    timeoutMs: 30000,
  },
  {
    id: 'angular',
    args: ['scripts/test-angular.mjs', '--watch=false'],
    timeoutMs: 180000,
  },
  {
    id: 'backend',
    args: [
      '--test',
      '--test-concurrency=1',
      ...(await readdir(join(root, 'server')))
        .filter((p) => p.endsWith('.test.mjs'))
        .sort()
        .map((p) => 'server/' + p),
    ],
    timeoutMs: 180000,
  },
  {
    id: 'build',
    args: ['node_modules/@angular/cli/bin/ng.js', 'build', '--configuration=production'],
    timeoutMs: 180000,
  },
  { id: 'browser', args: ['node_modules/@playwright/test/cli.js', 'test'], timeoutMs: 240000 },
  { id: 'desktop-shell', args: ['scripts/verify-desktop-shell.mjs'], timeoutMs: 120000 },
  { id: 'desktop-local', args: ['scripts/verify-desktop-local.mjs'], timeoutMs: 180000 },
  { id: 'desktop-update', args: ['scripts/verify-desktop-update.mjs'], timeoutMs: 180000 },
  { id: 'angular-delivery', args: ['scripts/verify-angular-delivery.mjs'], timeoutMs: 120000 },
  { id: 'workflow-evolution', args: ['scripts/verify-workflow-evolution.mjs'], timeoutMs: 120000 },
];
for (const name of ['ci-artifacts', 'test-results', 'playwright-report'])
  await rm(join(root, name), { recursive: true, force: true });
await mkdir(output, { recursive: true });
const sources = await captureVerificationSources(root);
await writeFile(join(output, 'source-manifest.json'), JSON.stringify(sources, null, 2) + '\n');
const head = spawnSync('git', ['rev-parse', 'HEAD'], {
  cwd: root,
  encoding: 'utf8',
  stdio: ['ignore', 'pipe', 'ignore'],
});
const summary = {
  startedAt: new Date().toISOString(),
  status: 'running',
  platform: process.platform,
  architecture: process.arch,
  node: process.version,
  gitHead: head.status === 0 ? head.stdout.trim() : null,
  sourceManifestSha256: hash(Buffer.from(JSON.stringify(sources))),
  lockfileSha256: hash(await readFile(join(root, 'package-lock.json'))),
  browserChannel: 'bundled-chromium',
  steps: commands.map((c) => ({
    id: c.id,
    command: [process.execPath, ...c.args],
    timeoutMs: c.timeoutMs,
    status: 'not-run',
    log: c.id + '.log',
  })),
};
async function save() {
  await writeFile(join(output, 'summary.json'), JSON.stringify(summary, null, 2) + '\n');
}
async function execute(command) {
  const log = createWriteStream(join(output, command.id + '.log'));
  const started = Date.now();
  const child = spawn(process.execPath, command.args, {
    cwd: root,
    env: {
      ...process.env,
      CI: 'true',
      FLOWDESK_E2E_CHANNEL: '',
      FLOWDESK_EXECUTOR: 'educational-v1',
      NG_BUILD_MAX_WORKERS: '1',
    },
    detached: process.platform !== 'win32',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let timedOut = false,
    errorMessage,
    forceTimer;
  const terminate = (signal) => {
    try {
      if (process.platform === 'win32') child.kill(signal);
      else if (child.pid) process.kill(-child.pid, signal);
    } catch {
      /* Already exited. */
    }
  };
  const timer = setTimeout(() => {
    timedOut = true;
    terminate('SIGTERM');
    forceTimer = setTimeout(() => terminate('SIGKILL'), 5000);
  }, command.timeoutMs);
  child.stdout.on('data', (data) => {
    log.write(data);
    process.stdout.write(data);
  });
  child.stderr.on('data', (data) => {
    log.write(data);
    process.stderr.write(data);
  });
  child.on('error', (error) => {
    errorMessage = error.message;
    log.write(error.message + '\n');
  });
  return await new Promise((resolveResult) =>
    child.on('close', (exitCode, signal) => {
      clearTimeout(timer);
      clearTimeout(forceTimer);
      log.end(() =>
        resolveResult({
          exitCode: exitCode ?? 1,
          signal,
          timedOut,
          durationMs: Date.now() - started,
          ...(errorMessage ? { error: errorMessage } : {}),
        }),
      );
    }),
  );
}
await save();
try {
  for (const [index, command] of commands.entries()) {
    const step = summary.steps[index];
    step.status = 'running';
    await save();
    Object.assign(step, await execute(command));
    if (step.exitCode !== 0 || step.timedOut) {
      step.status = 'failed';
      throw Error('Required check failed: ' + step.id);
    }
    if (step.id === 'specifications') {
      try {
        summary.specifications = await admitSpecificationReport(root, sources);
        step.evidenceAccepted = true;
      } catch (error) {
        step.evidenceAccepted = false;
        await appendFile(join(output, step.log), error.message + '\n');
        throw error;
      }
    }
    if (step.id === 'browser') {
      const result = JSON.parse(
        await readFile(join(root, 'playwright-report/results.json'), 'utf8'),
      );
      const cases = result.suites.flatMap((s) => s.specs || []);
      if (
        result.stats.expected !== 6 ||
        result.stats.skipped ||
        result.stats.unexpected ||
        result.stats.flaky ||
        JSON.stringify(cases.map((s) => s.title).sort()) !==
          JSON.stringify([...expectedScenarios].sort()) ||
        cases.some(
          (s) =>
            s.tests.length !== 1 ||
            s.tests[0].results.length !== 1 ||
            s.tests[0].results[0].status !== 'passed',
        )
      ) {
        step.status = 'failed';
        throw Error(
          'Browser report must contain one passing execution for each of the six required scenario IDs.',
        );
      }
      summary.browser = result.stats;
    }
    step.status = 'passed';
    await save();
  }
  summary.sourceUnchanged = false;
  await confirmVerificationSources(root, sources);
  summary.sourceUnchanged = true;
  summary.status = 'passed';
} catch (error) {
  summary.status = 'failed';
  summary.error = error.message;
  const running = summary.steps.find((step) => step.status === 'running');
  if (running) running.status = 'failed';
  process.exitCode = 1;
} finally {
  summary.finishedAt = new Date().toISOString();
  await save();
  console.log('Verification:', summary.status, '/ ci-artifacts/summary.json');
}
