import type { SavedWorkflow } from '../persistence/saved-workflow.schema';
import type { WorkflowDraft, WorkflowNode, Connection } from '../workflow-draft';
import type { WorkflowEditingFrame } from './workflow-editing-frame';
import { workflowEditingFrameSchema } from './workflow-editing-frame.schema';

export interface EditingSession {
  id: string;
  frame: WorkflowEditingFrame | null;
  baseline: SavedWorkflow | null;
  undo: WorkflowEditingFrame[];
  redo: WorkflowEditingFrame[];
}
export type WorkflowEdit =
  | { kind: 'rename'; name: string }
  | { kind: 'describe'; description: string | undefined }
  | { kind: 'add-node'; node: WorkflowNode }
  | { kind: 'configure-node'; node: WorkflowNode }
  | { kind: 'connect'; connection: Connection }
  | { kind: 'remove-node'; id: string }
  | { kind: 'remove-connection'; id: string };
export type EditingDecision =
  | { kind: 'accepted'; session: EditingSession }
  | { kind: 'no-op' }
  | { kind: 'rejected'; message: string };

function declaredDraft(draft: WorkflowDraft) {
  return {
    id: draft.id,
    name: draft.name,
    description: draft.description,
    nodes: draft.nodes.map((n) => ({
      id: n.id,
      label: n.label,
      kind: n.kind,
      operation: n.operation,
      personaId: n.personaId,
    })),
    connections: draft.connections.map((e) => ({
      id: e.id,
      sourceNodeId: e.sourceNodeId,
      sourcePort: e.sourcePort,
      targetNodeId: e.targetNodeId,
      targetPort: e.targetPort,
    })),
  };
}
export function sameDraft(a: WorkflowDraft, b: WorkflowDraft): boolean {
  return JSON.stringify(declaredDraft(a)) === JSON.stringify(declaredDraft(b));
}
export function boundedFrames(frames: WorkflowEditingFrame[]): WorkflowEditingFrame[] {
  return frames.slice(-50);
}
export function applyWorkflowEdit(session: EditingSession, edit: WorkflowEdit): EditingDecision {
  if (!session.frame) return { kind: 'rejected', message: 'Open or create a workflow first.' };
  const candidate = structuredClone(session.frame);
  const draft = candidate.draft;
  switch (edit.kind) {
    case 'describe':
      if (edit.description === undefined) delete draft.description;
      else draft.description = edit.description;
      break;
    case 'rename':
      draft.name = edit.name;
      break;
    case 'add-node':
      draft.nodes.push(structuredClone(edit.node));
      candidate.selectedNodeId = edit.node.id;
      break;
    case 'configure-node':
      if (!draft.nodes.some((n) => n.id === edit.node.id))
        return { kind: 'rejected', message: 'The node no longer exists.' };
      draft.nodes = draft.nodes.map((n) =>
        n.id === edit.node.id ? structuredClone(edit.node) : n,
      );
      break;
    case 'connect':
      draft.connections.push(structuredClone(edit.connection));
      break;
    case 'remove-node':
      if (!draft.nodes.some((n) => n.id === edit.id))
        return { kind: 'rejected', message: 'The node no longer exists.' };
      draft.nodes = draft.nodes.filter((n) => n.id !== edit.id);
      draft.connections = draft.connections.filter(
        (e) => e.sourceNodeId !== edit.id && e.targetNodeId !== edit.id,
      );
      if (candidate.selectedNodeId === edit.id) delete candidate.selectedNodeId;
      break;
    case 'remove-connection':
      if (!draft.connections.some((e) => e.id === edit.id))
        return { kind: 'rejected', message: 'The connection no longer exists.' };
      draft.connections = draft.connections.filter((e) => e.id !== edit.id);
      break;
  }
  const parsed = workflowEditingFrameSchema.safeParse(candidate);
  if (!parsed.success)
    return {
      kind: 'rejected',
      message: parsed.error.issues[0]?.message ?? 'Invalid editing frame.',
    };
  if (sameDraft(session.frame.draft, parsed.data.draft)) return { kind: 'no-op' };
  return {
    kind: 'accepted',
    session: {
      ...session,
      frame: parsed.data,
      undo: boundedFrames([...session.undo, structuredClone(session.frame)]),
      redo: [],
    },
  };
}
