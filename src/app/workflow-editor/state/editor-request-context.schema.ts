import { z } from 'zod';

export const editorRequestContextSchema = z
  .strictObject({
    requestId: z.uuid(),
    accessEpoch: z.number().int().nonnegative(),
    editingSessionId: z.uuid(),
    operation: z.enum(['load-library', 'save-persona', 'save-workflow', 'submit-run', 'load-run']),
    workflowId: z.string().trim().min(1).optional(),
    workflowRevision: z.string().trim().min(1).optional(),
    personaId: z.string().trim().min(1).optional(),
    runId: z.uuid().optional(),
  })
  .superRefine((context, ctx) => {
    const allowed: Record<typeof context.operation, string[]> = {
      'load-library': [],
      'save-persona': ['personaId'],
      'save-workflow': ['workflowId'],
      'submit-run': ['workflowId', 'workflowRevision'],
      'load-run': ['runId', 'workflowId', 'workflowRevision'],
    };
    const required = context.operation === 'load-run' ? ['runId'] : allowed[context.operation];
    const fields = {
      workflowId: context.workflowId,
      workflowRevision: context.workflowRevision,
      personaId: context.personaId,
      runId: context.runId,
    };
    for (const [name, value] of Object.entries(fields)) {
      if (
        (required.includes(name) && value === undefined) ||
        (value !== undefined && !allowed[context.operation].includes(name))
      )
        ctx.addIssue({
          code: 'custom',
          path: [name],
          message: 'Context fields must match the operation.',
        });
    }
    if (context.operation === 'load-run' && !!context.workflowId !== !!context.workflowRevision)
      ctx.addIssue({
        code: 'custom',
        message: 'Submission follow-up must carry both workflow identity and revision.',
      });
  });
