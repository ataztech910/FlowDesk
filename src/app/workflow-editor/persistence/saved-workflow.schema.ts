import { z } from 'zod';
import { workflowDraftSchema } from '../workflow-draft.schema';

const text = z.string().trim().min(1);
const uniqueIds = (items: { id: string }[]) =>
  new Set(items.map((item) => item.id)).size === items.length;
export const persistedDraftSchema = workflowDraftSchema
  .extend({
    id: text,
    name: text,
    nodes: z
      .array(workflowDraftSchema.shape.nodes.element.extend({ id: text }).strict())
      .refine(uniqueIds),
    connections: z
      .array(workflowDraftSchema.shape.connections.element.extend({ id: text }).strict())
      .refine(uniqueIds),
  })
  .strict();
export const savedWorkflowSchema = z.strictObject({ draft: persistedDraftSchema, revision: text });
export type SavedWorkflow = z.infer<typeof savedWorkflowSchema>;
