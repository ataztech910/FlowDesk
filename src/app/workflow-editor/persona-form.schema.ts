import { z } from 'zod';
import { agentPersonaSchema } from './agent-persona.schema';

const nonblank = z.string().trim().min(1, 'Enter a nonblank value.');

export const personaFormSchema = agentPersonaSchema.extend({
  name: nonblank,
  role: nonblank,
  instructions: nonblank,
  modelProfile: agentPersonaSchema.shape.modelProfile.extend({
    provider: nonblank,
    model: nonblank,
  }),
});
