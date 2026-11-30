import { z } from 'zod';

export const workflowRunReceiptSchema = z.strictObject({
  runId: z.uuid(),
  executor: z.enum(['educational-v1', 'adk-kitana-claude-v1']),
  status: z.enum(['completed', 'failed']),
});
export type WorkflowRunReceipt = z.infer<typeof workflowRunReceiptSchema>;
