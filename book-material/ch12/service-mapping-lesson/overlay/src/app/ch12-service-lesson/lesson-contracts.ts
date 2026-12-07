import { z } from 'zod';

const statusSchema = z.enum(['open', 'in-progress', 'completed']);
export const taskDraftSchema = z.strictObject({ title: z.string().trim().min(1) });
// Exercise-specific completion of the ai-result example introduced in Chapter 6.
export const aiResultSchema = z.strictObject({ status: statusSchema });
export const taskSchema = z.strictObject({
  id: z.uuid(),
  title: z.string().min(1),
  status: statusSchema,
  createdAt: z.iso.datetime(),
});
export type TaskDraft = z.infer<typeof taskDraftSchema>;
export type AIResult = z.infer<typeof aiResultSchema>;
export type Task = z.infer<typeof taskSchema>;
