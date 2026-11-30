import { mkdir, writeFile, rm } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { realpath } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { containedPath, validateSpecifications } from './spec-validation.mjs';
const args = process.argv.slice(2);
let root = fileURLToPath(new URL('../', import.meta.url)),
  output = 'validation-artifacts/specifications.json';
try {
  while (args.length) {
    const name = args.shift(),
      value = args.shift();
    if (!value || !['--root', '--report'].includes(name)) throw Error();
    if (name === '--root') root = value;
    else output = value;
  }
  root = await realpath(resolve(root));
  if (
    !['validation-artifacts', 'ci-artifacts'].includes(output.split('/')[0]) ||
    output.split('/').length < 2 ||
    !output.endsWith('.json')
  )
    throw Error();
  const destination = await containedPath(root, output);
  await rm(destination, { force: true });
  const report = await validateSpecifications(root);
  await mkdir(dirname(destination), { recursive: true });
  await writeFile(destination, JSON.stringify(report, null, 2) + '\n', { flag: 'w' });
  console.log('Specification validation: ' + report.status + ' / ' + output);
  console.log(
    'Rules: ' +
      report.checkedRules.length +
      '; errors: ' +
      report.diagnostics.length +
      '; planned outputs: ' +
      report.plannedOutputs.length +
      '; legacy snapshots: ' +
      report.legacySnapshots.length,
  );
  for (const d of report.diagnostics)
    console.log(d.path + (d.pointer ? ' ' + d.pointer : '') + ' [' + d.code + '] ' + d.message);
  process.exitCode = report.status === 'passed' ? 0 : 1;
} catch {
  console.error(
    'Specification validation failed: invalid arguments, unavailable input, or report write failure. No successful result was recorded.',
  );
  process.exitCode = 1;
}
