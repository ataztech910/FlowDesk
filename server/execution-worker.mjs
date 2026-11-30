import { parentPort, workerData } from 'node:worker_threads';
import { executeEducationalRun } from './educational-executor.mjs';
// Only a validated run crosses this boundary. Persistence stays in the parent.
parentPort.postMessage(executeEducationalRun(workerData));
