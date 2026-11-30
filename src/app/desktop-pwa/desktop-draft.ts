import type { z } from 'zod';
import type { desktopDraftSchema } from './desktop-draft.schema';
export type DesktopDraft = z.infer<typeof desktopDraftSchema>;
