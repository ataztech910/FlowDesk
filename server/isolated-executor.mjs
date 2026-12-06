import { Worker } from 'node:worker_threads';
export class ExecutionDeadlineError extends Error {}
export function executeIsolatedRun(
  initial,
  {
    deadlineMs = 5000,
    workerURL = new URL('./execution-worker.mjs', import.meta.url),
    signal,
  } = {},
) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason);
      return;
    }
    const started = performance.now();
    const worker = new Worker(workerURL, {
      workerData: initial,
      env: {},
      execArgv: [],
      stdout: true,
      stderr: true,
    });
    // Drain private streams without forwarding adapter diagnostics.
    worker.stdout.resume();
    worker.stderr.resume();
    const abort = () => {
      void worker.terminate().catch(() => {});
    };
    signal?.addEventListener('abort', abort, { once: true });
    let expired = false;
    let result;
    let failure;
    const timer = setTimeout(
      () => {
        expired = true;
        void worker.terminate().catch(() => {});
      },
      Math.max(0, deadlineMs - (performance.now() - started)),
    );
    worker.on('message', (value) => {
      if (!expired) result = value;
    });
    worker.on('error', (error) => {
      failure = error;
    });
    // Exit, rather than receipt of a message, releases the execution boundary.
    worker.once('exit', (code) => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      if (signal?.aborted) reject(signal.reason);
      else if (expired) reject(new ExecutionDeadlineError('Execution deadline elapsed.'));
      else if (failure || code !== 0 || result === undefined)
        reject(new Error('The educational worker could not complete.'));
      else resolve(result);
    });
  });
}
