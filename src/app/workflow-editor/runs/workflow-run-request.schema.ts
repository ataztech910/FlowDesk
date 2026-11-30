import { z } from 'zod';

export const workflowRunRequestSchema = z.strictObject({
  submissionId: z.uuid(),
  workflowId: z.string().trim().min(1),
  workflowRevision: z.string().trim().min(1),
  idea: z.string().trim().min(1),
});
export type WorkflowRunRequest = z.infer<typeof workflowRunRequestSchema>;
