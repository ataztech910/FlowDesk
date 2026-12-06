import { z } from 'zod';

const text = z.string().trim().min(1);
export const personaSchema = z.strictObject({
  id: text,
  name: text,
  role: text,
  instructions: text,
  modelProfile: z.strictObject({
    provider: text,
    model: text,
    temperature: z.number().finite().optional(),
  }),
});
const nodeSchema = z.strictObject({
  id: text,
  label: z.string(),
  kind: z.enum(['input', 'agent', 'condition', 'output']),
  operation: z.enum(['plan', 'review']).optional(),
  personaId: z.string().optional(),
});
const connectionSchema = z.strictObject({
  id: text,
  sourceNodeId: z.string(),
  sourcePort: z.string(),
  targetNodeId: z.string(),
  targetPort: z.string(),
});
export const uniqueIds = (items) => new Set(items.map((item) => item.id)).size === items.length;
export const workflowDescriptionSchema = z
  .string()
  .refine(
    (value) =>
      value.length > 0 &&
      value === value.replace(/\r\n?/g, '\n').trim() &&
      [...value].length <= 1000,
    'Invalid workflow description.',
  );
export const draftSchema = z.strictObject({
  id: text,
  name: text,
  description: workflowDescriptionSchema.optional(),
  nodes: z.array(nodeSchema).refine(uniqueIds, 'Duplicate node IDs'),
  connections: z.array(connectionSchema).refine(uniqueIds, 'Duplicate connection IDs'),
});
export const savedWorkflowSchema = z.strictObject({ draft: draftSchema, revision: text });
export const librarySchema = z.strictObject({
  personas: z.array(personaSchema).refine(uniqueIds, 'Duplicate persona IDs'),
  workflows: z
    .array(savedWorkflowSchema)
    .refine((items) => uniqueIds(items.map((item) => item.draft)), 'Duplicate workflow IDs'),
});

export class RepositoryError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}
