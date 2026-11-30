import type { z } from 'zod';
import type { workflowEditingFrameSchema } from './workflow-editing-frame.schema';

export type WorkflowEditingFrame = z.infer<typeof workflowEditingFrameSchema>;
