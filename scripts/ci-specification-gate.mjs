import { readFile, readdir, lstat } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { containedPath, validateSpecifications } from './spec-validation.mjs';

const rootFiles = [
  'package.json',
  'package-lock.json',
  'angular.json',
  'ngsw-config.json',
  'proxy.conf.json',
  'playwright.config.ts',
  'tsconfig.json',
  'tsconfig.app.json',
  'tsconfig.spec.json',
  '.prettierrc',
  '.gitignore',
  'firebase.json',
  'release-profile.json',
  'Dockerfile',
  '.dockerignore',
];
const sourceDirectories = [
  'src',
  'server',
  'fixtures',
  'public',
  'scripts',
  'specs',
  '.ai',
  'e2e',
  '.github',
  'docs',
];
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const sort = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

export async function captureVerificationSources(root) {
  const files = [...rootFiles];
  async function walk(directory) {
    const full = await containedPath(root, directory);
    if (!(await lstat(full)).isDirectory()) throw Error();
    for (const entry of await readdir(full, { withFileTypes: true })) {
      if (entry.name === '.DS_Store') continue;
      const file = directory + '/' + entry.name;
      if (entry.isSymbolicLink()) throw Error();
      if (entry.isDirectory()) await walk(file);
      else if (entry.isFile()) files.push(file);
      else throw Error();
    }
  }
  try {
    for (const directory of sourceDirectories) await walk(directory);
    const sources = [];
    for (const file of files.sort(sort)) {
      const full = await containedPath(root, file);
      if (!(await lstat(full)).isFile()) throw Error();
      sources.push({
        path: relative(root, full).split('\\').join('/'),
        sha256: sha(await readFile(full)),
      });
    }
    return sources;
  } catch {
    throw Error('Verification source snapshot could not be captured from regular contained files.');
  }
}

export async function confirmVerificationSources(root, capturedSources) {
  const actual = await captureVerificationSources(root);
  if (!isDeepStrictEqual(capturedSources, actual))
    throw Error('Verification source bytes changed after capture.');
}

export async function admitSpecificationReport(
  root,
  capturedSources,
  reportPath = 'ci-artifacts/specifications.json',
) {
  try {
    const file = await containedPath(root, reportPath);
    if (!(await lstat(file)).isFile()) throw Error();
    const supplied = JSON.parse(await readFile(file, 'utf8'));
    await confirmVerificationSources(root, capturedSources);
    const expected = await validateSpecifications(root);
    if (
      expected.status !== 'passed' ||
      !expected.inputDigest ||
      !expected.profileDigest ||
      !isDeepStrictEqual(supplied, expected)
    )
      throw Error();
    await confirmVerificationSources(root, capturedSources);
    return {
      status: 'passed',
      profile: expected.profile,
      inputDigest: expected.inputDigest,
      profileDigest: expected.profileDigest,
      reportPath,
      checkedRules: expected.checkedRules,
      sourceManifestSha256: sha(Buffer.from(JSON.stringify(capturedSources))),
    };
  } catch {
    throw Error(
      'Specification report admission failed: missing, invalid, stale or mismatched evidence.',
    );
  }
}
