import { access, readFile } from 'node:fs/promises';
import { constants } from 'node:fs';
import { tmpdir } from 'node:os';
import { backendConfig } from './backend-config.mjs';
import { resolve, dirname, join, isAbsolute } from 'node:path';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { executeIsolatedRun } from './isolated-executor.mjs';
import { runtimeEnvironment } from './adk-process.mjs';
export class RuntimeAdmissionError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
    this.status = code === 'runtime-unavailable' ? 503 : 422;
  }
}
const unsupported = () => {
  throw new RuntimeAdmissionError(
    'unsupported-runtime-profile',
    'Claude execution requires the supported product-plan graph and claude/sonnet personas without temperature.',
  );
};
export function assertClaudeProfile(workflow, personas) {
  const { nodes, connections } = workflow.draft;
  const one = (kind, operation) => {
    const matches = nodes.filter(
      (n) => n.kind === kind && (!operation || n.operation === operation),
    );
    if (matches.length !== 1) unsupported();
    return matches[0];
  };
  if (
    nodes.length !== 6 ||
    connections.length !== 5 ||
    personas.some(
      (p) =>
        p.modelProfile.provider !== 'claude' ||
        p.modelProfile.model !== 'sonnet' ||
        p.modelProfile.temperature !== undefined,
    )
  )
    unsupported();
  const input = one('input'),
    plan = one('agent', 'plan'),
    review = one('agent', 'review'),
    condition = one('condition');
  const outputs = nodes.filter((n) => n.kind === 'output');
  if (outputs.length !== 2) unsupported();
  const edge = (a, port, b, target) =>
    connections.some(
      (e) =>
        e.sourceNodeId === a.id &&
        e.sourcePort === port &&
        e.targetNodeId === b.id &&
        e.targetPort === target,
    );
  if (
    !edge(input, 'idea', plan, 'idea') ||
    !edge(plan, 'plan', review, 'plan') ||
    !edge(review, 'review', condition, 'review')
  )
    unsupported();
  const branches = ['approved', 'revision'].map((port) =>
    connections.find(
      (e) =>
        e.sourceNodeId === condition.id &&
        e.sourcePort === port &&
        e.targetPort === 'review' &&
        outputs.some((n) => n.id === e.targetNodeId),
    ),
  );
  if (branches.some((e) => !e) || branches[0].targetNodeId === branches[1].targetNodeId)
    unsupported();
}
async function packageVersion(name) {
  const require = createRequire(import.meta.url);
  let location = dirname(require.resolve(name));
  while (true) {
    try {
      const data = JSON.parse(await readFile(join(location, 'package.json'), 'utf8'));
      if (data.name === name) return data.version;
    } catch {}
    const parent = dirname(location);
    if (parent === location) throw Error('Missing runtime package.');
    location = parent;
  }
}
export function runtimeFromEnvironment(environment = process.env) {
  const { agentRuntime } = backendConfig(environment);
  const executor = environment.FLOWDESK_EXECUTOR || 'adk-kitana-claude-v1';
  if (executor === 'educational-v1')
    return {
      executor,
      admit() {},
      async ready() {
        return undefined;
      },
      execute: executeIsolatedRun,
    };
  if (executor !== 'adk-kitana-claude-v1' || process.platform === 'win32')
    throw Error('Unsupported execution runtime selection.');
  const cli = environment.FLOWDESK_CLAUDE_BIN || '';
  const config = {
    cli,
    environment: runtimeEnvironment(environment),
    transport: agentRuntime,
    ...(agentRuntime === 'api-key' ? { apiKey: environment.ANTHROPIC_API_KEY } : {}),
  };
  if (agentRuntime === 'api-key')
    return {
      executor,
      admit: assertClaudeProfile,
      async ready() {
        if (typeof config.apiKey !== 'string' || !config.apiKey.trim())
          throw new RuntimeAdmissionError(
            'runtime-unavailable',
            'Anthropic API runtime is not configured.',
          );
        const versions = await Promise.all(
          ['@google/adk', '@kitana-sdk/adk', '@kitana-sdk/core'].map(packageVersion),
        );
        return {
          provider: 'claude',
          requestedModel: 'sonnet',
          adkVersion: versions[0],
          kitanaAdkVersion: versions[1],
          kitanaCoreVersion: versions[2],
          nodeVersion: process.versions.node,
          transport: 'api-key',
        };
      },
      async execute(run, options) {
        const { executeAdkWorkflow } = await import('./adk-runtime.mjs');
        return executeAdkWorkflow(run, config, options);
      },
    };
  return {
    executor,
    admit: assertClaudeProfile,
    async ready() {
      try {
        if (!isAbsolute(cli)) throw Error();
        await access(cli, constants.X_OK);
        const invoke = (args) => {
          const r = spawnSync(cli, args, {
            encoding: 'utf8',
            env: config.environment,
            cwd: tmpdir(),
            timeout: 10000,
            maxBuffer: 65536,
          });
          if (r.status !== 0 || r.error) throw Error();
          return r.stdout;
        };
        const version = invoke(['--version']).match(/^([0-9]+\.[0-9]+\.[0-9]+)/)?.[1];
        if (version !== '2.1.239' || !JSON.parse(invoke(['auth', 'status'])).loggedIn)
          throw Error();
        const help = invoke(['--help']);
        for (const flag of [
          '--safe-mode',
          '--tools',
          '--no-session-persistence',
          '--strict-mcp-config',
        ])
          if (!help.includes(flag)) throw Error();
        const versions = await Promise.all(
          ['@google/adk', '@kitana-sdk/adk', '@kitana-sdk/core'].map(packageVersion),
        );
        if (
          JSON.stringify(versions) !== JSON.stringify(['2.3.0', '0.1.11', '0.1.8']) ||
          Number(process.versions.node.split('.')[0]) !== 26
        )
          throw Error();
        return {
          provider: 'claude',
          requestedModel: 'sonnet',
          adkVersion: versions[0],
          kitanaAdkVersion: versions[1],
          kitanaCoreVersion: versions[2],
          claudeCliVersion: version,
          nodeVersion: process.versions.node,
        };
      } catch {
        throw new RuntimeAdmissionError(
          'runtime-unavailable',
          'The configured Claude runtime or existing host CLI login is unavailable.',
        );
      }
    },
    async execute(run, options) {
      const { executeAdkWorkflow } = await import('./adk-runtime.mjs');
      return executeAdkWorkflow(run, config, options);
    },
  };
}
