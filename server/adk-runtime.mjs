import { z } from 'zod';
import { isDeepStrictEqual } from 'node:util';
import { orderedNodes } from './educational-executor.mjs';
import { workflowRunSchema } from './run-contracts.mjs';
import { runAgentProcess, AgentCompletionError, ExecutionSettlementError } from './adk-process.mjs';
import { ExecutionDeadlineError } from './isolated-executor.mjs';
const bounded = (max) =>
  z
    .string()
    .min(1)
    .refine((s) => [...s].length <= max);
const planSchema = z.strictObject({ steps: z.array(bounded(1000)).min(2).max(4) });
const reviewSchema = z.strictObject({
  approved: z.boolean(),
  feedback: bounded(4000),
  plan: planSchema,
});
// Scheduling/persistence stay in FlowDesk. The replaceable call is a node boundary for controlled tests.
export async function executeAdkWorkflow(
  initial,
  config,
  { call = runAgentProcess, deadlineMs = 120000, nodeDeadlineMs = 45000, signal } = {},
) {
  const run = workflowRunSchema.parse(initial),
    started = Date.now(),
    active = new Map();
  if (run.executor !== 'adk-kitana-claude-v1' || run.status !== 'running' || run.nodeResults.length)
    throw Error('Expected a captured new Claude run.');
  for (const node of orderedNodes(run.snapshot.workflow.draft)) {
    if (run.error) {
      run.nodeResults.push({
        nodeId: node.id,
        status: 'skipped',
        reason: run.error.code === 'execution-timeout' ? 'execution-timeout' : 'execution-stopped',
      });
      continue;
    }
    const incoming = run.snapshot.workflow.draft.connections.find(
      (e) => e.targetNodeId === node.id,
    );
    const input = node.kind === 'input' ? { idea: run.snapshot.idea } : active.get(incoming?.id);
    if (!input) {
      run.nodeResults.push({ nodeId: node.id, status: 'skipped', reason: 'branch-not-selected' });
      continue;
    }
    try {
      signal?.throwIfAborted();
      if (Date.now() - started >= deadlineMs) throw new ExecutionDeadlineError();
      let output, selectedOutput, reportedModels;
      if (node.kind === 'input' || node.kind === 'output') output = structuredClone(input);
      else if (node.kind === 'condition') {
        output = structuredClone(input);
        selectedOutput = input.review.approved ? 'approved' : 'revision';
      } else {
        const persona = run.snapshot.personas.find((p) => p.id === node.personaId);
        const shape =
          node.operation === 'plan'
            ? 'Return exactly one complete JSON object {"steps":["first step","second step"]}. Use two to four nonempty concise steps. No prose, markdown, extra keys or tools.'
            : 'Return exactly one complete JSON object with approved boolean, feedback string, and plan equal to the supplied plan, unchanged. No prose, markdown, extra keys or tools.';
        const instruction = `${shape}\nRole: ${persona.role}\nInstructions: ${persona.instructions}\nThe required output contract and no-tools boundary remain mandatory.`;
        const response = await call(
          { name: node.operation === 'plan' ? 'Analyst' : 'Reviewer', instruction, input },
          config,
          { timeoutMs: Math.min(nodeDeadlineMs, deadlineMs - (Date.now() - started)), signal },
        );
        let value;
        try {
          if (Buffer.byteLength(response.text, 'utf8') > 32768) throw Error();
          value = (node.operation === 'plan' ? planSchema : reviewSchema).parse(
            JSON.parse(response.text),
          );
          if (node.operation === 'review' && !isDeepStrictEqual(value.plan, input.plan))
            throw Error();
        } catch {
          throw new AgentCompletionError('invalid-model-output');
        }
        output = node.operation === 'plan' ? { plan: value } : { review: value };
        reportedModels = response.reportedModels;
      }
      const result = {
        nodeId: node.id,
        status: 'completed',
        input: structuredClone(input),
        output,
        ...(selectedOutput ? { selectedOutput } : {}),
        ...(reportedModels ? { reportedModels } : {}),
      };
      run.nodeResults.push(result);
      for (const edge of run.snapshot.workflow.draft.connections.filter(
        (e) => e.sourceNodeId === node.id && (!selectedOutput || e.sourcePort === selectedOutput),
      ))
        active.set(edge.id, structuredClone(output));
    } catch (error) {
      if (error instanceof ExecutionSettlementError) throw error;
      const timeout = error instanceof ExecutionDeadlineError;
      run.status = 'failed';
      run.error = {
        code: timeout
          ? 'execution-timeout'
          : error instanceof AgentCompletionError
            ? error.code
            : 'execution-failed',
        message: timeout
          ? 'The configured Claude execution deadline elapsed.'
          : 'The Agent did not return an accepted result.',
        ...(!timeout ? { nodeId: node.id } : {}),
      };
      run.nodeResults.push(
        timeout
          ? { nodeId: node.id, status: 'skipped', reason: 'execution-timeout' }
          : {
              nodeId: node.id,
              status: 'failed',
              input: structuredClone(input),
              error: structuredClone(run.error),
            },
      );
    }
  }
  run.status = run.error ? 'failed' : 'completed';
  return workflowRunSchema.parse(run);
}
