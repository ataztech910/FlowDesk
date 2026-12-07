import type { SavedWorkflow } from '../workflow-editor/persistence/saved-workflow.schema';

// The callback is an implementation dependency, not an additional Artifact token.
export function recordSaveObservation(
  savedWorkflow: SavedWorkflow,
  record: (saved: SavedWorkflow) => void,
  policy: 'warn' | 'skip',
): void {
  try {
    record(savedWorkflow);
  } catch {
    if (policy === 'warn') console.warn('Optional save observation unavailable.');
  }
}
