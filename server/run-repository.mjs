import { mkdir, readdir, readFile, writeFile, rename, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { RepositoryError } from './contracts.mjs';
import { workflowRunSchema, workflowRunRequestSchema, graphProblems } from './run-contracts.mjs';
import { ExecutionDeadlineError } from './isolated-executor.mjs';
import { runtimeFromEnvironment, RuntimeAdmissionError } from './runtime-configuration.mjs';
import { ExecutionSettlementError } from './adk-process.mjs';

export class RunError extends Error {
  constructor(status, code, message, runId) {
    super(message);
    this.status = status;
    this.code = code;
    if (runId !== undefined) this.runId = runId;
  }
}

export class RunRepository {
  constructor(
    library,
    { beforeRename = async () => {}, execute, runtime = runtimeFromEnvironment() } = {},
  ) {
    this.library = library;
    this.directory = join(library.directory, 'runs');
    this.beforeRename = beforeRename;
    this.runtime = runtime;
    this.execute = execute ?? runtime.execute;
    this.bindings = new Map();
    this.replays = new WeakSet();
    this.active = 0;
  }
  path(id) {
    if (!z.uuid().safeParse(id).success)
      throw new RunError(400, 'invalid-input', 'Provide a valid run UUID.');
    return join(this.directory, `${id}.json`);
  }
  async read(id) {
    const path = this.path(id);
    let raw;
    try {
      raw = await readFile(path, 'utf8');
    } catch (error) {
      if (error.code === 'ENOENT') throw new RunError(404, 'not-found', 'The run was not found.');
      throw new RepositoryError('storage-failure', 'The run could not be read.');
    }
    try {
      const run = workflowRunSchema.parse(JSON.parse(raw));
      if (run.id !== id) throw new Error('Mismatched record.');
      return run;
    } catch {
      throw new RepositoryError('invalid-stored-data', 'The stored run is invalid.');
    }
  }
  async write(value) {
    const run = workflowRunSchema.parse(value);
    const path = this.path(run.id);
    const temporary = join(this.directory, `.${run.id}-${randomUUID()}.tmp`);
    try {
      await mkdir(this.directory, { recursive: true });
      await writeFile(temporary, JSON.stringify(run, null, 2), { flag: 'wx', mode: 0o600 });
      await this.beforeRename(run);
      await rename(temporary, path);
    } catch {
      throw new RepositoryError('storage-failure', 'The run could not be saved.');
    } finally {
      await unlink(temporary).catch(() => {});
    }
  }
  wasReplay(receipt) {
    return this.replays.has(receipt);
  }
  bindingKey(scope) {
    return JSON.stringify([scope.workspaceId, scope.principalId, scope.submissionId]);
  }
  receipt(run) {
    return { runId: run.id, executor: run.executor, status: run.status };
  }
  async submit(value, context) {
    if (!context?.canRun || !context.workspaceId || context.principalId !== 'local-operator')
      throw new RunError(403, 'forbidden', 'An operator grant is required.');
    const parsed = workflowRunRequestSchema.safeParse(value);
    if (!parsed.success)
      throw new RunError(400, 'invalid-input', 'Provide a saved workflow revision and an idea.');
    const request = parsed.data;
    const submission = {
      workspaceId: context.workspaceId,
      principalId: context.principalId,
      submissionId: request.submissionId,
    };
    const key = this.bindingKey(submission);
    // Capture and initial registration share the library-save lock. Execution does not.
    const initial = await this.library.exclusive(async () => {
      const bound = this.bindings.get(key);
      if (bound) {
        const run = await this.read(bound);
        if (
          run.snapshot.workflow.draft.id !== request.workflowId ||
          run.snapshot.workflow.revision !== request.workflowRevision ||
          run.snapshot.idea !== request.idea
        )
          throw new RunError(
            409,
            'submission-conflict',
            'This submission identity belongs to a different request.',
          );
        if (run.status === 'running')
          throw new RunError(
            409,
            'submission-pending',
            'The original run is registered. Retrieve its result.',
            run.id,
          );
        return { replay: run };
      }
      if (Array.from(request.idea).length > 4000)
        throw new RunError(
          422,
          'execution-limit',
          'Execution permits at most 4000 Unicode code points in the idea.',
        );
      const library = await this.library.read();
      const workflow = library.workflows.find((item) => item.draft.id === request.workflowId);
      if (!workflow) throw new RunError(404, 'not-found', 'The saved workflow was not found.');
      if (workflow.revision !== request.workflowRevision)
        throw new RunError(409, 'stale-workflow', 'Save or reload the current workflow revision.');
      if (workflow.draft.nodes.length > 32 || workflow.draft.connections.length > 64)
        throw new RunError(
          422,
          'execution-limit',
          'Execution permits at most 32 nodes and 64 connections.',
        );
      if (this.active >= 1)
        throw new RunError(
          429,
          'execution-capacity',
          'One execution is already active. No work was queued.',
        );
      const references = new Set(
        workflow.draft.nodes.filter((node) => node.kind === 'agent').map((node) => node.personaId),
      );
      const personas = library.personas.filter((persona) => references.has(persona.id));
      if (personas.length !== references.size)
        throw new RunError(422, 'missing-persona', 'Every Agent needs a saved persona.');
      if (graphProblems(workflow.draft, personas).length)
        throw new RunError(422, 'invalid-graph', 'The saved graph is not ready for execution.');
      let runtimeMetadata;
      try {
        this.runtime.admit(workflow, personas);
        runtimeMetadata = await this.runtime.ready();
      } catch (error) {
        if (error instanceof RuntimeAdmissionError)
          throw new RunError(error.status, error.code, error.message);
        throw error;
      }
      const run = workflowRunSchema.parse({
        id: randomUUID(),
        executor: this.runtime.executor,
        ...(runtimeMetadata ? { runtime: runtimeMetadata } : {}),
        submission,
        status: 'running',
        snapshot: structuredClone({ workflow, personas, idea: request.idea }),
        nodeResults: [],
      });
      await this.write(run);
      this.bindings.set(key, run.id);
      this.active++;
      return run;
    });
    if (initial.replay) {
      const receipt = this.receipt(initial.replay);
      this.replays.add(receipt);
      return receipt;
    }
    let terminal;
    const attempt = structuredClone(initial);
    try {
      // The adapter receives a copy, so an unexpected exception cannot mutate the capture.
      terminal = workflowRunSchema.parse(await this.execute(attempt));
      if (
        terminal.id !== initial.id ||
        terminal.executor !== initial.executor ||
        JSON.stringify(terminal.runtime) !== JSON.stringify(initial.runtime) ||
        terminal.status === 'running' ||
        JSON.stringify(terminal.snapshot) !== JSON.stringify(initial.snapshot) ||
        JSON.stringify(terminal.submission) !== JSON.stringify(initial.submission)
      )
        throw new Error('Invalid adapter result.');
    } catch (error) {
      if (error instanceof ExecutionSettlementError) throw error;
      const timedOut = error instanceof ExecutionDeadlineError;
      const partial = workflowRunSchema.safeParse({ ...initial, nodeResults: attempt.nodeResults });
      const retained =
        (!timedOut || initial.executor === 'adk-kitana-claude-v1') && partial.success
          ? partial.data.nodeResults
          : [];
      const recorded = new Set(retained.map((result) => result.nodeId));
      terminal = {
        ...initial,
        status: 'failed',
        error: {
          code: timedOut ? 'execution-timeout' : 'execution-failed',
          message: timedOut
            ? initial.executor === 'educational-v1'
              ? 'The execution exceeded its 5000 ms deadline.'
              : 'The configured execution deadline elapsed.'
            : 'The selected adapter could not complete the run.',
        },
        nodeResults: [
          ...retained,
          ...initial.snapshot.workflow.draft.nodes
            .filter((node) => !recorded.has(node.id))
            .map((node) => ({
              nodeId: node.id,
              status: 'skipped',
              reason: timedOut ? 'execution-timeout' : 'execution-stopped',
            })),
        ],
      };
    }
    await this.write(terminal);
    this.active--;
    return this.receipt(terminal);
  }
  async recover() {
    this.bindings.clear();
    this.active = 0;
    let files;
    try {
      files = await readdir(this.directory);
    } catch (error) {
      if (error.code === 'ENOENT') return;
      throw new RepositoryError('storage-failure', 'Run recovery could not read stored records.');
    }
    for (const file of files.filter((name) => name.endsWith('.json')).sort()) {
      const id = file.slice(0, -5);
      if (!z.uuid().safeParse(id).success)
        throw new RepositoryError('invalid-stored-data', 'Invalid stored run filename.');
      const run = await this.read(id);
      if (run.submission) {
        const key = this.bindingKey(run.submission);
        if (this.bindings.has(key))
          throw new RepositoryError(
            'invalid-stored-data',
            'Conflicting stored submission bindings.',
          );
        this.bindings.set(key, run.id);
      }
      if (run.status !== 'running') continue;
      const recorded = new Set(run.nodeResults.map((result) => result.nodeId));
      run.status = 'failed';
      run.error = {
        code: 'interrupted',
        message: 'The backend stopped before the run was confirmed.',
      };
      for (const node of run.snapshot.workflow.draft.nodes)
        if (!recorded.has(node.id))
          run.nodeResults.push({ nodeId: node.id, status: 'skipped', reason: 'interrupted' });
      await this.write(run);
    }
  }
}
