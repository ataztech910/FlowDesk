import { graphProblems, workflowRunSchema } from './run-contracts.mjs';

export function orderedNodes(draft) {
  const remaining = new Map(draft.nodes.map((node) => [node.id, node]));
  const visited = new Set();
  const ordered = [];
  while (remaining.size) {
    const ready = [...remaining.values()]
      .filter((node) =>
        draft.connections
          .filter((edge) => edge.targetNodeId === node.id)
          .every((edge) => visited.has(edge.sourceNodeId)),
      )
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    if (!ready.length) throw new Error('Invalid cyclic graph.');
    const node = ready[0];
    remaining.delete(node.id);
    visited.add(node.id);
    ordered.push(node);
  }
  return ordered;
}

export function executeEducationalRun(initial, { beforeNode = () => {} } = {}) {
  const run = workflowRunSchema.parse(initial);
  const draft = run.snapshot.workflow.draft;
  if (
    run.status !== 'running' ||
    run.nodeResults.length ||
    graphProblems(draft, run.snapshot.personas).length
  )
    throw new Error('Expected a new runnable record.');
  const active = new Map();
  for (const node of orderedNodes(draft)) {
    if (run.error) {
      run.nodeResults.push({ nodeId: node.id, status: 'skipped', reason: 'execution-stopped' });
      continue;
    }
    const edge = draft.connections.find((item) => item.targetNodeId === node.id);
    const input = node.kind === 'input' ? { idea: run.snapshot.idea } : active.get(edge?.id);
    if (!input) {
      run.nodeResults.push({ nodeId: node.id, status: 'skipped', reason: 'branch-not-selected' });
      continue;
    }
    try {
      beforeNode(node);
      let output;
      let selectedOutput;
      if (node.kind === 'input' || node.kind === 'output') output = structuredClone(input);
      else if (node.kind === 'agent' && node.operation === 'plan') {
        const steps = input.idea
          .split(';')
          .map((step) => step.trim())
          .filter(Boolean);
        if (!steps.length) throw new Error('No plan segments.');
        output = { plan: { steps } };
      } else if (node.kind === 'agent') {
        const approved =
          input.plan.steps.length >= 2 && input.plan.steps.every((step) => [...step].length >= 10);
        output = {
          review: {
            approved,
            feedback: approved
              ? 'Approved by educational checklist.'
              : 'Add at least two steps of ten characters each.',
            plan: structuredClone(input.plan),
          },
        };
      } else {
        selectedOutput = input.review.approved ? 'approved' : 'revision';
        output = structuredClone(input);
      }
      run.nodeResults.push({
        nodeId: node.id,
        status: 'completed',
        input: structuredClone(input),
        output,
        ...(selectedOutput ? { selectedOutput } : {}),
      });
      for (const connection of draft.connections.filter(
        (item) =>
          item.sourceNodeId === node.id && (!selectedOutput || item.sourcePort === selectedOutput),
      ))
        active.set(connection.id, structuredClone(output));
    } catch {
      const error = {
        code: 'execution-failed',
        message: 'The educational node could not produce an output.',
        nodeId: node.id,
      };
      run.error = error;
      run.nodeResults.push({
        nodeId: node.id,
        status: 'failed',
        input: structuredClone(input),
        error,
      });
    }
  }
  run.status = run.error ? 'failed' : 'completed';
  return workflowRunSchema.parse(run);
}
