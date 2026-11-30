import type { Connection, WorkflowDraft, WorkflowNode } from './workflow-draft';
import type { AgentPersona } from './agent-persona';

export interface Port {
  id: string;
  contract: 'idea' | 'plan' | 'review';
}

export function ports(node: WorkflowNode): { inputs: Port[]; outputs: Port[] } {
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

export function connectionProblem(
  nodes: WorkflowNode[],
  edges: Connection[],
  edge: Connection,
): string | null {
  const source = nodes.find((n) => n.id === edge.sourceNodeId);
  const target = nodes.find((n) => n.id === edge.targetNodeId);
  if (!source || !target) return 'Both connection endpoints must exist.';
  if (source.id === target.id) return 'A node cannot connect to itself.';
  const from = ports(source).outputs.find((p) => p.id === edge.sourcePort);
  const to = ports(target).inputs.find((p) => p.id === edge.targetPort);
  if (!from || !to) return 'Choose an existing output and input port.';
  if (from.contract !== to.contract)
    return 'Incompatible ports: ' + from.contract + ' cannot supply ' + to.contract + '.';
  if (edges.some((e) => e.id === edge.id)) return 'Connection identifiers must be unique.';
  if (
    edges.some(
      (e) =>
        e.sourceNodeId === source.id &&
        e.sourcePort === edge.sourcePort &&
        e.targetNodeId === target.id &&
        e.targetPort === edge.targetPort,
    )
  )
    return 'This connection already exists.';
  if (edges.some((e) => e.targetNodeId === target.id && e.targetPort === edge.targetPort))
    return 'This input already has a source. Remove its connection first.';
  // Adding source -> target is cyclic if target already reaches source.
  const pending = [target.id];
  const visited = new Set<string>();
  while (pending.length) {
    const id = pending.pop()!;
    if (id === source.id) return 'This connection would create a cycle.';
    if (visited.has(id)) continue;
    visited.add(id);
    pending.push(...edges.filter((e) => e.sourceNodeId === id).map((e) => e.targetNodeId));
  }
  return null;
}

export function graphProblems(draft: WorkflowDraft, personas: AgentPersona[]): string[] {
  const issues: string[] = [];
  const inputs = draft.nodes.filter((n) => n.kind === 'input');
  if (inputs.length !== 1) issues.push('Use exactly one Input node.');
  if (!draft.nodes.some((n) => n.kind === 'output')) issues.push('Add at least one Output node.');
  if (new Set(draft.nodes.map((n) => n.id)).size !== draft.nodes.length)
    issues.push('Node identifiers must be unique.');
  if (new Set(draft.connections.map((e) => e.id)).size !== draft.connections.length)
    issues.push('Connection identifiers must be unique.');
  for (const node of draft.nodes) {
    if (!node.label.trim()) issues.push(node.id + ': enter a node label.');
    if (node.kind === 'agent') {
      if (!node.operation) issues.push(node.label + ': select an operation.');
      if (!personas.some((p) => p.id === node.personaId))
        issues.push(node.label + ': select an existing persona.');
    } else if (node.operation || node.personaId)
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
    const problem = connectionProblem(
      draft.nodes,
      draft.connections.filter((e) => e !== edge),
      edge,
    );
    if (problem) issues.push(problem);
  }
  if (inputs.length === 1) {
    const reached = new Set<string>();
    const pending = [inputs[0].id];
    while (pending.length) {
      const id = pending.pop()!;
      if (reached.has(id)) continue;
      reached.add(id);
      pending.push(
        ...draft.connections.filter((e) => e.sourceNodeId === id).map((e) => e.targetNodeId),
      );
    }
    for (const node of draft.nodes)
      if (!reached.has(node.id)) issues.push(node.label + ': unreachable from Input.');
  }
  return [...new Set(issues)];
}
