import { z } from 'zod';

const canonical = (value: string) => value.replace(/\r\n?/g, '\n').trim();
export const workflowDescriptionSchema = z
  .string()
  .refine(
    (value) => value.length > 0 && value === canonical(value) && [...value].length <= 1000,
    'Use a nonempty canonical description of at most 1000 Unicode code points.',
  );

export function normalizeWorkflowDescription(
  input: unknown,
): { ok: true; description: string | undefined } | { ok: false; message: string } {
  if (typeof input !== 'string') return { ok: false, message: 'Description must be text.' };
  const value = canonical(input);
  if ([...value].length > 1000)
    return { ok: false, message: 'Description must contain at most 1000 Unicode code points.' };
  return { ok: true, description: value || undefined };
}
