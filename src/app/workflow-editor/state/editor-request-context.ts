import type { z } from 'zod';
import type { editorRequestContextSchema } from './editor-request-context.schema';

export type EditorRequestContext = z.infer<typeof editorRequestContextSchema>;
