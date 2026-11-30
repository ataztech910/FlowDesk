import { z } from 'zod';
import { savedWorkflowSchema } from '../persistence/saved-workflow.schema';
import { workflowEditingFrameSchema } from './workflow-editing-frame.schema';

export const workflowDraftRecoverySchema = z
  .strictObject({
    formatVersion: z.literal('v2'),
    workspaceId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
    principalId: z.enum(['local-reader', 'local-operator']),
    capturedAt: z.iso.datetime(),
    frame: workflowEditingFrameSchema,
    rememberedSaved: savedWorkflowSchema.optional(),
  })
  .superRefine((record, ctx) => {
    if (record.rememberedSaved && record.rememberedSaved.draft.id !== record.frame.draft.id)
      ctx.addIssue({ code: 'custom', message: 'Saved provenance must identify this workflow.' });
  });

export const legacyWorkflowDraftRecoverySchema = z
  .strictObject({
    formatVersion: z.literal('v1'),
    capturedAt: z.iso.datetime(),
    frame: workflowEditingFrameSchema,
    rememberedSaved: savedWorkflowSchema.optional(),
  })
  .superRefine((record, ctx) => {
    if (record.rememberedSaved && record.rememberedSaved.draft.id !== record.frame.draft.id)
      ctx.addIssue({ code: 'custom', message: 'Saved provenance must identify this workflow.' });
  });
