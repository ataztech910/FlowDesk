import { realpath, mkdir, rm, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { containedPath } from './spec-validation.mjs';
import { qualifyAngularRelease } from './release-contract.mjs';

try {
  const args = process.argv.slice(2),
    seen = new Set();
  let root = fileURLToPath(new URL('../', import.meta.url));
  let report = 'release-artifacts/candidate.json';
  while (args.length) {
    const name = args.shift(),
      value = args.shift();
    if (!['--root', '--report'].includes(name) || !value || seen.has(name)) throw Error();
    seen.add(name);
    if (name === '--root') root = value;
    else report = value;
  }
  root = await realpath(resolve(root));
  if (!report.startsWith('release-artifacts/') || !report.endsWith('.json')) throw Error();
  let destination = await containedPath(root, report);
  await rm(destination, { force: true });
  const candidate = await qualifyAngularRelease(root);
  await mkdir(dirname(destination), { recursive: true });
  destination = await containedPath(root, report);
  await writeFile(destination, JSON.stringify(candidate, null, 2) + '\n', { flag: 'wx' });
  console.log('Angular release qualification: ' + candidate.status + ' / ' + report);
  for (const blocker of candidate.blockers) console.log(blocker);
  console.log('Publication: ' + candidate.publicationStatus);
  process.exitCode = candidate.status === 'eligible' ? 0 : 1;
} catch {
  console.error(
    'Release qualification failed: invalid arguments, unavailable inputs, or report write failure. No eligible result was recorded.',
  );
  process.exitCode = 1;
}
