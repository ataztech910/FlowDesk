import { z } from 'zod';
import { savedWorkflowSchema } from '../persistence/saved-workflow.schema';
import { persistedPersonaSchema } from '../persistence/workflow-library.schema';
import { workflowPayloadsSchema } from '../workflow-payloads.schema';
import { graphProblems, ports } from '../workflow-graph.rules';

const runPlan = workflowPayloadsSchema.shape.plan.strict();
const runReview = workflowPayloadsSchema.shape.review.extend({ plan: runPlan }).strict();
const runPayload = z
  .strictObject({
    idea: z.string().optional(),
    plan: runPlan.optional(),
    review: runReview.optional(),
  })
  .refine(
    (value) => Object.values(value).filter((item) => item !== undefined).length === 1,
    'Exactly one payload contract is required.',
  );
const runtimeMetadataSchema = z
  .strictObject({
    provider: z.literal('claude'),
    requestedModel: z.literal('sonnet'),
    adkVersion: z.string().min(1),
    kitanaAdkVersion: z.string().min(1),
    kitanaCoreVersion: z.string().min(1),
    claudeCliVersion: z.string().min(1).optional(),
    transport: z.enum(['local-cli', 'api-key']).optional(),
    nodeVersion: z.string().min(1),
  })
  .refine(
    (value) =>
      value.transport === 'api-key'
        ? value.claudeCliVersion === undefined
        : !!value.claudeCliVersion,
    'Runtime metadata must match its authentication transport.',
  );
const executionErrorSchema = z.strictObject({
  code: z.enum([
    'execution-failed',
    'interrupted',
    'execution-timeout',
    'provider-failure',
    'invalid-model-output',
  ]),
  message: z.string().min(1),
  nodeId: z.string().min(1).optional(),
});
const nodeResultSchema = z.strictObject({
  nodeId: z.string().min(1),
  reportedModels: z.array(z.string().min(1).max(200)).min(1).max(16).optional(),
  status: z.enum(['completed', 'failed', 'skipped']),
  input: runPayload.optional(),
  output: runPayload.optional(),
  selectedOutput: z.string().optional(),
  reason: z.string().min(1).optional(),
  error: executionErrorSchema.optional(),
});
export const workflowRunSchema = z
  .strictObject({
    id: z.uuid(),
    executor: z.enum(['educational-v1', 'adk-kitana-claude-v1']),
    runtime: runtimeMetadataSchema.optional(),
    status: z.enum(['running', 'completed', 'failed']),
    submission: z
      .strictObject({
        workspaceId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
        principalId: z.enum(['local-reader', 'local-operator']),
        submissionId: z.uuid(),
      })
      .optional(),
    snapshot: z.strictObject({
      workflow: savedWorkflowSchema,
      personas: z.array(persistedPersonaSchema),
      idea: z.string().trim().min(1),
    }),
    nodeResults: z.array(nodeResultSchema),
    error: executionErrorSchema.optional(),
  })
  .superRefine((run, ctx) => {
    const invalid = (message: string) => ctx.addIssue({ code: 'custom', message });
    const { draft } = run.snapshot.workflow;
    const personas = run.snapshot.personas;
    const needed = new Set(
      draft.nodes.filter((node) => node.kind === 'agent').map((node) => node.personaId),
    );
    if (
      new Set(personas.map((persona) => persona.id)).size !== personas.length ||
      personas.length !== needed.size ||
      personas.some((persona) => !needed.has(persona.id))
    )
      invalid('Snapshot personas must match the referenced identities.');
    if (graphProblems(draft, personas).length) invalid('The snapshot graph must be executable.');
    const byId = new Map(draft.nodes.map((node) => [node.id, node]));
    const resultsById = new Map(run.nodeResults.map((result) => [result.nodeId, result]));
    if (run.executor === 'adk-kitana-claude-v1') {
      if (!run.runtime) invalid('Claude records require captured runtime metadata.');
      if (
        personas.some(
          (p) =>
            p.modelProfile.provider !== 'claude' ||
            p.modelProfile.model !== 'sonnet' ||
            p.modelProfile.temperature !== undefined,
        )
      )
        invalid('Claude snapshot has an unsupported model profile.');
      const validPlan = (valuePLAN: { steps: string[] }) =>
        valuePLAN.steps.length >= 2 &&
        valuePLAN.steps.length <= 4 &&
        valuePLAN.steps.every((step) => step.length > 0 && [...step].length <= 1000);
      for (const result of run.nodeResults) {
        const node = byId.get(result.nodeId);
        if (result.reportedModels && (node?.kind !== 'agent' || result.status === 'skipped'))
          invalid('Model metadata belongs to an executed Claude Agent.');
        if (node?.kind === 'agent' && result.status === 'completed') {
          if (!result.reportedModels?.length)
            invalid('Completed Claude Agents require observed model names.');
          if (node.operation === 'plan' && (!result.output?.plan || !validPlan(result.output.plan)))
            invalid('Invalid Claude plan.');
          if (node.operation === 'review') {
            const review = result.output?.review;
            if (
              !review ||
              !validPlan(review.plan) ||
              !review.feedback.length ||
              [...review.feedback].length > 4000 ||
              JSON.stringify(review.plan) !== JSON.stringify(result.input?.plan)
            )
              invalid('Invalid Claude review or changed plan.');
          }
        }
      }
    } else if (run.runtime || run.nodeResults.some((r) => r.reportedModels))
      invalid('Educational records cannot carry Claude runtime metadata.');

    if (new Set(run.nodeResults.map((result) => result.nodeId)).size !== run.nodeResults.length)
      invalid('Duplicate node results.');
    if (run.status !== 'running' && run.nodeResults.length !== draft.nodes.length)
      invalid('Terminal runs require one result per node.');
    if ((run.status === 'failed') !== (run.error !== undefined))
      invalid('Run status and error disagree.');
    if (run.error?.nodeId && !byId.has(run.error.nodeId))
      invalid('Run error refers to an unknown node.');
    for (const result of run.nodeResults) {
      const node = byId.get(result.nodeId);
      if (!node) {
        invalid('Unknown result node.');
        continue;
      }
      const nodePorts = ports(node);
      const incoming = draft.connections.find((edge) => edge.targetNodeId === node.id);
      const upstream = incoming ? resultsById.get(incoming.sourceNodeId) : undefined;
      const active =
        node.kind === 'input' ||
        (upstream?.status === 'completed' &&
          (upstream.selectedOutput === undefined ||
            upstream.selectedOutput === incoming?.sourcePort));
      if (result.status === 'completed' && !active) invalid('An inactive node cannot complete.');
      if (
        result.status === 'completed' &&
        node.kind !== 'input' &&
        JSON.stringify(result.input) !== JSON.stringify(upstream?.output)
      )
        invalid('Received payload must match the connected active output.');
      if (result.status === 'skipped' && result.reason === 'branch-not-selected' && active)
        invalid('An active node cannot be branch-skipped.');
      const inputContract = node.kind === 'input' ? 'idea' : nodePorts.inputs[0]?.contract;
      const outputContract = node.kind === 'output' ? 'review' : nodePorts.outputs[0]?.contract;
      if (result.input && (!inputContract || result.input[inputContract] === undefined))
        invalid('Input contract does not match the node.');
      if (result.output && (!outputContract || result.output[outputContract] === undefined))
        invalid('Output contract does not match the node.');
      if (result.status === 'completed') {
        if (!result.input || !result.output || result.error || result.reason)
          invalid('Completed result requires payloads and no failure or skip.');
        if (
          node.kind === 'input' &&
          (result.input?.idea !== run.snapshot.idea || result.output?.idea !== run.snapshot.idea)
        )
          invalid('Input must record the supplied idea.');
        if (node.kind === 'condition') {
          const selected = result.input?.review?.approved ? 'approved' : 'revision';
          if (
            result.selectedOutput !== selected ||
            JSON.stringify(result.input) !== JSON.stringify(result.output)
          )
            invalid('Condition must forward the review through the selected branch.');
        } else if (result.selectedOutput !== undefined) invalid('Only Conditions select a branch.');
        if (
          node.kind === 'output' &&
          JSON.stringify(result.input) !== JSON.stringify(result.output)
        )
          invalid('Output must preserve its input.');
      } else if (result.status === 'failed') {
        if (
          run.status !== 'failed' ||
          !['execution-failed', 'provider-failure', 'invalid-model-output'].includes(
            result.error?.code ?? '',
          ) ||
          result.error?.nodeId !== node.id ||
          result.output ||
          result.reason ||
          result.selectedOutput !== undefined
        )
          invalid('Invalid failed node result.');
        if (run.error?.nodeId !== node.id || run.error.code !== result.error?.code)
          invalid('Node failure must match the run error.');
      } else {
        if (
          result.input ||
          result.output ||
          result.error ||
          result.selectedOutput !== undefined ||
          !result.reason
        )
          invalid('Skipped nodes contain only a reason.');
        const allowed =
          run.status === 'failed'
            ? ['branch-not-selected', 'execution-stopped', 'interrupted', 'execution-timeout']
            : ['branch-not-selected'];
        if (!allowed.includes(result.reason ?? ''))
          invalid('Skip reason does not match run status.');
        if (result.reason === 'execution-timeout' && run.error?.code !== 'execution-timeout')
          invalid('Timeout skip requires execution timeout.');
        if (result.reason === 'interrupted' && run.error?.code !== 'interrupted')
          invalid('Interrupted skip requires interrupted recovery.');
      }
    }
    if (
      run.error?.nodeId &&
      !run.nodeResults.some(
        (result) => result.nodeId === run.error?.nodeId && result.status === 'failed',
      )
    )
      invalid('Missing failed node result.');
  });
export type WorkflowRun = z.infer<typeof workflowRunSchema>;
export type NodeResult = WorkflowRun['nodeResults'][number];
