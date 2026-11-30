import { z } from 'zod';

export const workflowDraftSchema = z.object({
  id: z.string(),
  name: z.string(),
  nodes: z.array(
    z.object({
      id: z.string(),
      label: z.string(),
      kind: z.enum(['input', 'agent', 'condition', 'output']),
      operation: z.enum(['plan', 'review']).optional(),
      personaId: z.string().optional(),
    }),
  ),
  connections: z.array(
    z.object({
      id: z.string(),
      sourceNodeId: z.string(),
      sourcePort: z.string(),
      targetNodeId: z.string(),
      targetPort: z.string(),
    }),
  ),
});
