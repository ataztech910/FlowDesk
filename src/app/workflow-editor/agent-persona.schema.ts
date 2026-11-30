import { z } from 'zod';

export const agentPersonaSchema = z.object({
  id: z.string(),
  name: z.string(),
  role: z.string(),
  instructions: z.string(),
  modelProfile: z.object({
    provider: z.string(),
    model: z.string(),
    temperature: z.number().optional(),
  }),
});
