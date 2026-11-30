import type { z } from 'zod';
import type { workflowDraftSchema } from './workflow-draft.schema';

export type WorkflowDraft = z.infer<typeof workflowDraftSchema>;
export type WorkflowNode = WorkflowDraft['nodes'][number];
export type Connection = WorkflowDraft['connections'][number];
