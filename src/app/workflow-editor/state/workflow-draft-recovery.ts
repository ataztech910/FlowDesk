import type { z } from 'zod';
import type { workflowDraftRecoverySchema } from './workflow-draft-recovery.schema';

export type WorkflowDraftRecovery = z.infer<typeof workflowDraftRecoverySchema>;
