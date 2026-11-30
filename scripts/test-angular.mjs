// Node's native Web Storage must not shadow jsdom in Angular/Vitest workers.
import { spawn } from 'node:child_process';
const child = spawn(
  process.execPath,
  ['node_modules/@angular/cli/bin/ng.js', 'test', ...process.argv.slice(2)],
  {
    stdio: 'inherit',
    env: {
      ...process.env,
      NODE_OPTIONS: [process.env.NODE_OPTIONS, '--no-experimental-webstorage']
        .filter(Boolean)
        .join(' '),
    },
  },
);
child.once('error', () => {
  process.exitCode = 1;
});
child.once('exit', (code) => {
  process.exitCode = code ?? 1;
});
