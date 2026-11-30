import { z } from 'zod';
import { workflowDraftRecoverySchema } from '../workflow-editor/state/workflow-draft-recovery.schema';
export const desktopDraftSchema = z
  .strictObject({
    ...workflowDraftRecoverySchema.shape,
    formatVersion: z.literal('desktop-v1'),
    enabledAt: z.iso.datetime(),
  })
  .superRefine((record, ctx) => {
    if (record.rememberedSaved && record.rememberedSaved.draft.id !== record.frame.draft.id)
      ctx.addIssue({ code: 'custom', message: 'Saved provenance must identify this workflow.' });
  });
