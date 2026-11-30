import { z } from 'zod';
import { agentPersonaSchema } from '../agent-persona.schema';
import { savedWorkflowSchema } from './saved-workflow.schema';

const text = z.string().trim().min(1);
export const persistedPersonaSchema = agentPersonaSchema
  .extend({
    id: text,
    name: text,
    role: text,
    instructions: text,
    modelProfile: agentPersonaSchema.shape.modelProfile
      .extend({
        provider: text,
        model: text,
        temperature: z.number().finite().optional(),
      })
      .strict(),
  })
  .strict();
export const workflowLibrarySchema = z.strictObject({
  personas: z
    .array(persistedPersonaSchema)
    .refine((items) => new Set(items.map((item) => item.id)).size === items.length),
  workflows: z
    .array(savedWorkflowSchema)
    .refine((items) => new Set(items.map((item) => item.draft.id)).size === items.length),
});
export type WorkflowLibrary = z.infer<typeof workflowLibrarySchema>;
export type PersistedPersona = z.infer<typeof persistedPersonaSchema>;
