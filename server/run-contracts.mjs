// Generated from the pure Angular graph/payload/run schema modules. See server/README.md.
import { z } from "zod";
import { savedWorkflowSchema, personaSchema as persistedPersonaSchema } from "./contracts.mjs";
export function ports(node) {
    switch (node.kind) {
        case 'input':
            return { inputs: [], outputs: [{ id: 'idea', contract: 'idea' }] };
        case 'agent':
            if (node.operation === 'plan')
                return {
                    inputs: [{ id: 'idea', contract: 'idea' }],
                    outputs: [{ id: 'plan', contract: 'plan' }],
                };
            if (node.operation === 'review')
                return {
                    inputs: [{ id: 'plan', contract: 'plan' }],
                    outputs: [{ id: 'review', contract: 'review' }],
                };
            return { inputs: [], outputs: [] };
        case 'condition':
            return {
                inputs: [{ id: 'review', contract: 'review' }],
                outputs: [
                    { id: 'approved', contract: 'review' },
                    { id: 'revision', contract: 'review' },
                ],
            };
        case 'output':
            return { inputs: [{ id: 'review', contract: 'review' }], outputs: [] };
    }
}
export function connectionProblem(nodes, edges, edge) {
    const source = nodes.find((n) => n.id === edge.sourceNodeId);
    const target = nodes.find((n) => n.id === edge.targetNodeId);
    if (!source || !target)
        return 'Both connection endpoints must exist.';
    if (source.id === target.id)
        return 'A node cannot connect to itself.';
    const from = ports(source).outputs.find((p) => p.id === edge.sourcePort);
    const to = ports(target).inputs.find((p) => p.id === edge.targetPort);
    if (!from || !to)
        return 'Choose an existing output and input port.';
    if (from.contract !== to.contract)
        return 'Incompatible ports: ' + from.contract + ' cannot supply ' + to.contract + '.';
    if (edges.some((e) => e.id === edge.id))
        return 'Connection identifiers must be unique.';
    if (edges.some((e) => e.sourceNodeId === source.id &&
        e.sourcePort === edge.sourcePort &&
        e.targetNodeId === target.id &&
        e.targetPort === edge.targetPort))
        return 'This connection already exists.';
    if (edges.some((e) => e.targetNodeId === target.id && e.targetPort === edge.targetPort))
        return 'This input already has a source. Remove its connection first.';
    // Adding source -> target is cyclic if target already reaches source.
    const pending = [target.id];
    const visited = new Set();
    while (pending.length) {
        const id = pending.pop();
        if (id === source.id)
            return 'This connection would create a cycle.';
        if (visited.has(id))
            continue;
        visited.add(id);
        pending.push(...edges.filter((e) => e.sourceNodeId === id).map((e) => e.targetNodeId));
    }
    return null;
}
export function graphProblems(draft, personas) {
    const issues = [];
    const inputs = draft.nodes.filter((n) => n.kind === 'input');
    if (inputs.length !== 1)
        issues.push('Use exactly one Input node.');
    if (!draft.nodes.some((n) => n.kind === 'output'))
        issues.push('Add at least one Output node.');
    if (new Set(draft.nodes.map((n) => n.id)).size !== draft.nodes.length)
        issues.push('Node identifiers must be unique.');
    if (new Set(draft.connections.map((e) => e.id)).size !== draft.connections.length)
        issues.push('Connection identifiers must be unique.');
    for (const node of draft.nodes) {
        if (!node.label.trim())
            issues.push(node.id + ': enter a node label.');
        if (node.kind === 'agent') {
            if (!node.operation)
                issues.push(node.label + ': select an operation.');
            if (!personas.some((p) => p.id === node.personaId))
                issues.push(node.label + ': select an existing persona.');
        }
        else if (node.operation || node.personaId)
            issues.push(node.label + ': agent settings belong only to Agent nodes.');
        for (const port of ports(node).inputs) {
            if (!draft.connections.some((e) => e.targetNodeId === node.id && e.targetPort === port.id))
                issues.push(node.label + ': connect input ' + port.id + '.');
        }
        for (const port of ports(node).outputs) {
            if (!draft.connections.some((e) => e.sourceNodeId === node.id && e.sourcePort === port.id))
                issues.push(node.label + ': connect output ' + port.id + '.');
        }
    }
    for (const edge of draft.connections) {
        const problem = connectionProblem(draft.nodes, draft.connections.filter((e) => e !== edge), edge);
        if (problem)
            issues.push(problem);
    }
    if (inputs.length === 1) {
        const reached = new Set();
        const pending = [inputs[0].id];
        while (pending.length) {
            const id = pending.pop();
            if (reached.has(id))
                continue;
            reached.add(id);
            pending.push(...draft.connections.filter((e) => e.sourceNodeId === id).map((e) => e.targetNodeId));
        }
        for (const node of draft.nodes)
            if (!reached.has(node.id))
                issues.push(node.label + ': unreachable from Input.');
    }
    return [...new Set(issues)];
}
const plan = z.object({ steps: z.array(z.string()) });
export const workflowPayloadsSchema = z.object({
    idea: z.string(),
    plan,
    review: z.object({ approved: z.boolean(), feedback: z.string(), plan }),
});
export const workflowRunRequestSchema = z.strictObject({
    submissionId: z.uuid(),
    workflowId: z.string().trim().min(1),
    workflowRevision: z.string().trim().min(1),
    idea: z.string().trim().min(1),
});
export const workflowRunReceiptSchema = z.strictObject({
    runId: z.uuid(),
    executor: z.enum(['educational-v1', 'adk-kitana-claude-v1']),
    status: z.enum(['completed', 'failed']),
});
const runPlan = workflowPayloadsSchema.shape.plan.strict();
const runReview = workflowPayloadsSchema.shape.review.extend({ plan: runPlan }).strict();
const runPayload = z
    .strictObject({
    idea: z.string().optional(),
    plan: runPlan.optional(),
    review: runReview.optional(),
})
    .refine((value) => Object.values(value).filter((item) => item !== undefined).length === 1, 'Exactly one payload contract is required.');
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
    .refine((value) => value.transport === 'api-key'
    ? value.claudeCliVersion === undefined
    : !!value.claudeCliVersion, 'Runtime metadata must match its authentication transport.');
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
    const invalid = (message) => ctx.addIssue({ code: 'custom', message });
    const { draft } = run.snapshot.workflow;
    const personas = run.snapshot.personas;
    const needed = new Set(draft.nodes.filter((node) => node.kind === 'agent').map((node) => node.personaId));
    if (new Set(personas.map((persona) => persona.id)).size !== personas.length ||
        personas.length !== needed.size ||
        personas.some((persona) => !needed.has(persona.id)))
        invalid('Snapshot personas must match the referenced identities.');
    if (graphProblems(draft, personas).length)
        invalid('The snapshot graph must be executable.');
    const byId = new Map(draft.nodes.map((node) => [node.id, node]));
    const resultsById = new Map(run.nodeResults.map((result) => [result.nodeId, result]));
    if (run.executor === 'adk-kitana-claude-v1') {
        if (!run.runtime)
            invalid('Claude records require captured runtime metadata.');
        if (personas.some((p) => p.modelProfile.provider !== 'claude' ||
            p.modelProfile.model !== 'sonnet' ||
            p.modelProfile.temperature !== undefined))
            invalid('Claude snapshot has an unsupported model profile.');
        const validPlan = (valuePLAN) => valuePLAN.steps.length >= 2 &&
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
                    if (!review ||
                        !validPlan(review.plan) ||
                        !review.feedback.length ||
                        [...review.feedback].length > 4000 ||
                        JSON.stringify(review.plan) !== JSON.stringify(result.input?.plan))
                        invalid('Invalid Claude review or changed plan.');
                }
            }
        }
    }
    else if (run.runtime || run.nodeResults.some((r) => r.reportedModels))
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
        const active = node.kind === 'input' ||
            (upstream?.status === 'completed' &&
                (upstream.selectedOutput === undefined ||
                    upstream.selectedOutput === incoming?.sourcePort));
        if (result.status === 'completed' && !active)
            invalid('An inactive node cannot complete.');
        if (result.status === 'completed' &&
            node.kind !== 'input' &&
            JSON.stringify(result.input) !== JSON.stringify(upstream?.output))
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
            if (node.kind === 'input' &&
                (result.input?.idea !== run.snapshot.idea || result.output?.idea !== run.snapshot.idea))
                invalid('Input must record the supplied idea.');
            if (node.kind === 'condition') {
                const selected = result.input?.review?.approved ? 'approved' : 'revision';
                if (result.selectedOutput !== selected ||
                    JSON.stringify(result.input) !== JSON.stringify(result.output))
                    invalid('Condition must forward the review through the selected branch.');
            }
            else if (result.selectedOutput !== undefined)
                invalid('Only Conditions select a branch.');
            if (node.kind === 'output' &&
                JSON.stringify(result.input) !== JSON.stringify(result.output))
                invalid('Output must preserve its input.');
        }
        else if (result.status === 'failed') {
            if (run.status !== 'failed' ||
                !['execution-failed', 'provider-failure', 'invalid-model-output'].includes(result.error?.code ?? '') ||
                result.error?.nodeId !== node.id ||
                result.output ||
                result.reason ||
                result.selectedOutput !== undefined)
                invalid('Invalid failed node result.');
            if (run.error?.nodeId !== node.id || run.error.code !== result.error?.code)
                invalid('Node failure must match the run error.');
        }
        else {
            if (result.input ||
                result.output ||
                result.error ||
                result.selectedOutput !== undefined ||
                !result.reason)
                invalid('Skipped nodes contain only a reason.');
            const allowed = run.status === 'failed'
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
    if (run.error?.nodeId &&
        !run.nodeResults.some((result) => result.nodeId === run.error?.nodeId && result.status === 'failed'))
        invalid('Missing failed node result.');
});
