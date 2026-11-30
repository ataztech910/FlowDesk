import { test as base, expect } from '@playwright/test';
import { fork } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { randomBytes } from 'node:crypto';
type Server = { url: string; operator: string; workspace: string };
export const test = base.extend<{ server: Server }>({
  server: async ({}, use, info) => {
    const directory = await mkdtemp(join(tmpdir(), 'flowdesk-e2e-'));
    const operator = randomBytes(32).toString('base64url');
    const workspace = 'e2e-workspace';
    const child = fork(resolve('e2e/server.mjs'), [], {
      env: {
        ...process.env,
        FLOWDESK_DATA_DIR: directory,
        FLOWDESK_WORKSPACE_ID: workspace,
        FLOWDESK_OPERATOR_KEY: operator,
        FLOWDESK_READER_KEY: randomBytes(32).toString('base64url'),
      },
      stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
    });
    let startedEmpty = false;
    const output: string[] = [];
    child.stdout?.on('data', (chunk) => output.push(String(chunk)));
    child.stderr?.on('data', (chunk) => output.push(String(chunk)));
    const exit = new Promise<void>((resolveExit) => child.once('exit', () => resolveExit()));
    try {
      const url = await new Promise<string>((resolveReady, reject) => {
        const timer = setTimeout(() => reject(Error('E2E server readiness timeout.')), 15000);
        child.once('message', (value: unknown) => {
          clearTimeout(timer);
          if (
            typeof value === 'object' &&
            value !== null &&
            'url' in value &&
            typeof value.url === 'string'
          )
            resolveReady(value.url);
          else reject(Error('Invalid server readiness message.'));
        });
        child.once('error', (error) => {
          clearTimeout(timer);
          reject(error);
        });
        child.once('exit', () => {
          clearTimeout(timer);
          reject(Error('E2E server exited before readiness.'));
        });
      });
      const response = await fetch(url + '/api/workflow-library', {
        headers: { Authorization: 'Bearer ' + operator },
      });
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ personas: [], workflows: [] });
      startedEmpty = true;
      await use({ url, operator, workspace });
    } finally {
      const killTimer = setTimeout(() => child.kill('SIGKILL'), 5000);
      if (child.exitCode === null && child.signalCode === null) child.kill('SIGTERM');
      await exit;
      clearTimeout(killTimer);
      await rm(directory, { recursive: true, force: true });
      await writeFile(info.outputPath('server.log'), output.join(''));
      await info.attach('lifecycle', {
        body: JSON.stringify({
          processExited: true,
          temporaryDirectoryRemoved: true,
          isolatedRepositoryStartedEmpty: startedEmpty,
        }),
        contentType: 'application/json',
      });
    }
  },
});
export { expect };
