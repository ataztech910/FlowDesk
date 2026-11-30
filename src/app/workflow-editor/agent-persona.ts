import type { z } from 'zod';
import type { agentPersonaSchema } from './agent-persona.schema';

export type AgentPersona = z.infer<typeof agentPersonaSchema>;
