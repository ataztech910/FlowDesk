import { normalizeWorkflowDescription } from '../workflow-description.schema';
import {
  applyWorkflowEdit,
  type EditingDecision,
  type EditingSession,
} from './workflow-editing-transitions';

export function applyWorkflowDescription(
  editingSession: EditingSession,
  description: unknown,
  inputDecision: { resolved: boolean },
): EditingDecision {
  if (inputDecision.resolved !== true)
    return {
      kind: 'rejected',
      message: 'Resolve unapplied input before applying the description.',
    };
  const normalized = normalizeWorkflowDescription(description);
  if (!normalized.ok) return { kind: 'rejected', message: normalized.message };
  return applyWorkflowEdit(editingSession, {
    kind: 'describe',
    description: normalized.description,
  });
}
