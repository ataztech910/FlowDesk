import { fork, spawn } from 'node:child_process';
import { access, mkdtemp, rm } from 'node:fs/promises';
import { constants } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { setTimeout as delay } from 'node:timers/promises';
import { randomUUID } from 'node:crypto';
import { ExecutionDeadlineError } from './isolated-executor.mjs';
export class ExecutionSettlementError extends Error {}
export class AgentCompletionError extends Error {
  constructor(code = 'provider-failure') {
    super('The selected Agent could not produce an accepted result.');
    this.code = code;
  }
}
export const completionFlags = [
  '--safe-mode',
  '--tools',
  '',
  '--no-session-persistence',
  '--disable-slash-commands',
  '--strict-mcp-config',
  '--mcp-config',
  '{"mcpServers":{}}',
];
export function runtimeEnvironment(source = process.env) {
  const allowed = {};
  for (const key of ['HOME', 'USER', 'PATH', 'TMPDIR', 'LANG', 'LC_ALL', 'SYSTEMROOT', 'WINDIR'])
    if (source[key]) allowed[key] = source[key];
  allowed.DISABLE_AUTOUPDATER = '1';
  return allowed;
}
function signalGroup(pid, signal, kill) {
  try {
    kill(-pid, signal);
  } catch (e) {
    if (e.code !== 'ESRCH') throw e;
  }
}
function groupExists(pid, kill) {
  try {
    kill(-pid, 0);
    return true;
  } catch (e) {
    if (e.code === 'ESRCH') return false;
    throw e;
  }
}
// A separate process group owns the runtime and every non-detached CLI descendant.
export async function runAgentProcess(
  payload,
  config,
  {
    timeoutMs = 45000,
    graceMs = 5000,
    settlementMs = 5000,
    hostURL = new URL(import.meta.url),
    kill = process.kill,
    signal,
  } = {},
) {
  signal?.throwIfAborted();
  if (process.platform === 'win32') throw new AgentCompletionError();
  const directory = await mkdtemp(join(tmpdir(), 'flowdesk-agent-'));
  let child,
    settled = false;
  try {
    let answer,
      timedOut = false,
      processFailed = false,
      exited = false,
      exitCode;
    const deadline = performance.now() + timeoutMs;
    child = fork(hostURL, ['--agent-host'], {
      cwd: directory,
      env: { ...runtimeEnvironment(config.environment), TMPDIR: directory },
      detached: true,
      execArgv: [],
      stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
    });
    let outputBytes = 0;
    const discard = (chunk) => {
      outputBytes += chunk.length;
    };
    child.stdout.on('data', discard);
    child.stderr.on('data', discard);
    child.on('message', (value) => {
      if (!timedOut) answer = value;
    });
    child.on('error', () => {
      processFailed = true;
      // A failed spawn has no owned process. IPC errors with a PID do not prove exit.
      if (!child.pid) exited = true;
    });
    child.once('exit', (code) => {
      exited = true;
      exitCode = code;
    });
    try {
      child.send(
        {
          payload,
          cli: config.cli,
          directory,
          transport: config.transport ?? 'local-cli',
          ...(config.transport === 'api-key' ? { apiKey: config.apiKey } : {}),
        },
        (error) => {
          if (error) processFailed = true;
        },
      );
    } catch {
      processFailed = true;
    }
    let stopping = false,
      termRequested = false,
      killRequested = false,
      killAt,
      confirmationLimit;
    // All OS control operations are awaited here, never thrown from timer/data callbacks.
    while (!settled) {
      const now = performance.now();
      if (
        !stopping &&
        (signal?.aborted || exited || processFailed || outputBytes > 262144 || now >= deadline)
      ) {
        timedOut = !exited && now >= deadline;
        stopping = true;
        killAt = now + (signal?.aborted ? Math.min(graceMs, 1000) : graceMs);
        confirmationLimit =
          killAt + (signal?.aborted ? Math.min(settlementMs, 1000) : settlementMs);
      }
      if (stopping) {
        let exists;
        try {
          exists = child.pid ? groupExists(child.pid, kill) : false;
        } catch {
          // EPERM and other probe errors mean unknown, never absent.
          exists = undefined;
        }
        if (exited && exists === false) {
          settled = true;
          break;
        }
        if (!termRequested) {
          termRequested = true;
          try {
            if (child.pid) signalGroup(child.pid, 'SIGTERM', kill);
          } catch {
            // Continue bounded escalation; signal failure is not settlement.
          }
        }
        if (!killRequested && now >= killAt) {
          killRequested = true;
          try {
            if (child.pid) signalGroup(child.pid, 'SIGKILL', kill);
          } catch {
            // A later confirmed absence may still settle; otherwise fail closed.
          }
        }
        if (now >= confirmationLimit)
          throw new ExecutionSettlementError('Local execution settlement could not be confirmed.');
      }
      await delay(25);
    }
    signal?.throwIfAborted();
    if (timedOut) throw new ExecutionDeadlineError('The Agent deadline elapsed.');
    if (processFailed || exitCode !== 0 || !answer || outputBytes > 262144)
      throw new AgentCompletionError();
    if (answer.error) throw new AgentCompletionError(answer.error);
    if (typeof answer.text !== 'string' || Buffer.byteLength(answer.text, 'utf8') > 32768)
      throw new AgentCompletionError('invalid-model-output');
    if (
      !Array.isArray(answer.reportedModels) ||
      !answer.reportedModels.length ||
      answer.reportedModels.length > 16 ||
      answer.reportedModels.some((s) => typeof s !== 'string' || !s.length || s.length > 200)
    )
      throw new AgentCompletionError();
    return { text: answer.text, reportedModels: answer.reportedModels };
  } finally {
    if (child) {
      child.stdout.destroy();
      child.stderr.destroy();
      try {
        if (child.connected) child.disconnect();
      } catch {}
      // Unknown owned work must not keep the API's event loop hostage. Its capacity stays held.
      child.unref();
    }
    if (!child || settled) await rm(directory, { recursive: true, force: true });
  }
}

async function agentHost({ payload, cli, directory, transport = 'local-cli', apiKey }) {
  if (transport === 'local-cli') await access(cli, constants.X_OK);
  else if (transport !== 'api-key' || !apiKey) throw new AgentCompletionError();
  const require = createRequire(import.meta.url);
  const platform = require(join(dirname(require.resolve('@kitana-sdk/core')), 'platform.js'));
  let modelNames = [],
    calls = 0,
    protocolError;
  platform.isBinaryAvailable = (binary) => binary === 'claude';
  if (transport === 'local-cli')
    platform.spawnAsync = (binary, args) => {
      if (
        binary !== 'claude' ||
        ++calls !== 1 ||
        !args.includes('--model') ||
        args[args.indexOf('--model') + 1] !== 'sonnet'
      )
        throw new AgentCompletionError();
      const child = spawn(cli, [...args, ...completionFlags], {
        cwd: directory,
        env: { ...runtimeEnvironment(), TMPDIR: directory },
        detached: false,
        stdio: ['pipe', 'pipe', 'pipe'],
      });
      let stdout = '',
        bytes = 0,
        errors = 0;
      child.stdout.on('data', (chunk) => {
        bytes += Buffer.byteLength(chunk);
        if (bytes > 262144) {
          protocolError = 'invalid-model-output';
          child.kill('SIGKILL');
        } else stdout += chunk;
      });
      child.stderr.on('data', (chunk) => {
        errors += chunk.length;
        if (errors > 8192) {
          protocolError = 'provider-failure';
          child.kill('SIGKILL');
        }
      });
      child.once('close', (code, signal) => {
        try {
          const value = JSON.parse(stdout);
          if (
            code !== 0 ||
            signal ||
            value.is_error ||
            value.num_turns !== 1 ||
            value.type !== 'result'
          )
            protocolError = 'provider-failure';
          modelNames = Object.keys(value.modelUsage ?? {});
        } catch {
          protocolError = 'provider-failure';
        }
      });
      return child;
    };
  // No alternate HTTP transport is allowed in the runtime host.
  if (transport === 'local-cli')
    globalThis.fetch = async () => {
      throw new AgentCompletionError();
    };
  if (transport === 'api-key') {
    // Use the documented SDK fetch shim so the host transport is explicit and testable.
    const fromCore = createRequire(require.resolve('@kitana-sdk/core'));
    fromCore('@anthropic-ai/sdk/shims/web');
  }
  const { LlmAgent, Runner, InMemorySessionService, StreamingMode } = await import('@google/adk');
  const { KitanaLlm } = await import('@kitana-sdk/adk');
  const model = new KitanaLlm(
    transport === 'api-key'
      ? { model: 'claude-sonnet-4-6', chain: ['api-key'], apiKeys: { anthropic: apiKey } }
      : { model: 'sonnet', chain: ['claude'] },
  );
  if (transport === 'api-key') {
    const complete = model.router.complete.bind(model.router);
    model.router.complete = async (request) => {
      if (++calls !== 1) throw new AgentCompletionError();
      const result = await complete(request);
      if (result.provider !== 'api-key' || typeof result.model !== 'string')
        throw new AgentCompletionError();
      modelNames = [result.model];
      return result;
    };
  }
  const agent = new LlmAgent({
    name: payload.name,
    model,
    instruction: payload.instruction,
  });
  const appName = 'flowdesk_runtime',
    userId = 'captured_operator',
    sessionId = randomUUID();
  const sessionService = new InMemorySessionService();
  await sessionService.createSession({ appName, userId, sessionId });
  const runner = new Runner({ appName, agent, sessionService });
  let texts = [];
  for await (const event of runner.runAsync({
    userId,
    sessionId,
    newMessage: { role: 'user', parts: [{ text: JSON.stringify(payload.input) }] },
    runConfig: { streamingMode: StreamingMode.NONE, maxLlmCalls: 1 },
  })) {
    if (event.errorCode) throw new AgentCompletionError(protocolError ?? 'provider-failure');
    if (!event.partial && event.content?.role === 'model') {
      if (event.content.parts?.some((p) => p.functionCall || p.functionResponse))
        throw new AgentCompletionError();
      const text = event.content.parts?.map((p) => p.text ?? '').join('');
      if (text) texts.push(text);
    }
  }
  if (protocolError) throw new AgentCompletionError(protocolError);
  if (calls !== 1 || texts.length !== 1 || !modelNames.length) throw new AgentCompletionError();
  return { text: texts[0], reportedModels: modelNames };
}
if (process.argv.includes('--agent-host')) {
  process.once('message', async (request) => {
    let value;
    try {
      value = await agentHost(request);
    } catch (error) {
      value = { error: error instanceof AgentCompletionError ? error.code : 'provider-failure' };
    }
    process.send(value, () => process.exit(0));
  });
}
