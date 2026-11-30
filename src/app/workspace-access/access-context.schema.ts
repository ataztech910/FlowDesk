import { z } from 'zod';
export const workspaceAccessContextSchema = z
  .strictObject({
    workspaceId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
    principalId: z.enum(['local-reader', 'local-operator']),
    canWrite: z.boolean(),
    canRun: z.boolean(),
  })
  .refine(
    (c) => c.canWrite === (c.principalId === 'local-operator') && c.canRun === c.canWrite,
    'Capabilities must match the verified grant.',
  );
export type WorkspaceAccessContext = z.infer<typeof workspaceAccessContextSchema>;
