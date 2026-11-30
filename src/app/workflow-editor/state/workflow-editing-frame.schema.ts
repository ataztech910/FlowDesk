import { z } from 'zod';
import { workflowDraftSchema } from '../workflow-draft.schema';
import { connectionProblem } from '../workflow-graph.rules';

const identity = z.string().refine((value) => !!value.trim(), 'An identity is required.');
const draft = workflowDraftSchema
  .extend({
    id: identity,
    nodes: z.array(workflowDraftSchema.shape.nodes.element.extend({ id: identity }).strict()),
    connections: z.array(
      workflowDraftSchema.shape.connections.element.extend({ id: identity }).strict(),
    ),
  })
  .strict();

export const workflowEditingFrameSchema = z
  .strictObject({
    draft,
    selectedNodeId: identity.optional(),
  })
  .superRefine((frame, ctx) => {
    const fail = (message: string) => ctx.addIssue({ code: 'custom', message });
    const { nodes, connections } = frame.draft;
    if (new Set(nodes.map((n) => n.id)).size !== nodes.length)
      fail('Node identities must be unique.');
    if (new Set(connections.map((e) => e.id)).size !== connections.length)
      fail('Connection identities must be unique.');
    if (frame.selectedNodeId !== undefined && !nodes.some((n) => n.id === frame.selectedNodeId))
      fail('Selection must resolve in the applied graph.');
    for (const edge of connections) {
      const problem = connectionProblem(
        nodes,
        connections.filter((e) => e !== edge),
        edge,
      );
      if (problem) fail(problem);
    }
  });
