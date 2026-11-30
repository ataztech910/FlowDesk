import { z } from 'zod';

const plan = z.object({ steps: z.array(z.string()) });
export const workflowPayloadsSchema = z.object({
  idea: z.string(),
  plan,
  review: z.object({ approved: z.boolean(), feedback: z.string(), plan }),
});
