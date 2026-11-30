import { PersistenceFailure } from '../persistence/persistence-error.schema';
import { RunServiceFailure } from '../runs/run-service-error.schema';
import type { EditorRequestContext } from '../state/editor-request-context';

export interface EditorServiceFeedback {
  category:
    | 'access'
    | 'admission'
    | 'submission'
    | 'connection'
    | 'waiting'
    | 'confirmation'
    | 'revision'
    | 'storage'
    | 'record'
    | 'input'
    | 'service';
  title: string;
  hint: string;
}
// Presentation only: callers must first accept the request and access context.
export function classifyServiceFeedback(
  operation: EditorRequestContext['operation'],
  error: unknown,
): EditorServiceFeedback {
  const failure =
    error instanceof PersistenceFailure || error instanceof RunServiceFailure ? error : undefined;
  const code = failure?.serverError?.code;
  const feedback = (
    category: EditorServiceFeedback['category'],
    title: string,
    hint: string,
  ): EditorServiceFeedback => ({ category, title, hint });
  if (code === 'unauthenticated')
    return feedback(
      'access',
      'Workspace access required',
      'Verify access again before using protected records.',
    );
  if (code === 'forbidden')
    return feedback(
      'access',
      'Action not permitted',
      'Your authorized draft is retained. Saving and running require operator access.',
    );
  if (code === 'unsupported-runtime-profile')
    return feedback(
      'admission',
      'Runtime profile not supported',
      'Use the supported graph and claude/sonnet personas without temperature. No run was registered.',
    );
  if (code === 'runtime-unavailable')
    return feedback(
      'service',
      'Configured runtime unavailable',
      'The host Claude runtime or login is not ready. No alternate executor was started.',
    );
  if (code === 'execution-limit')
    return feedback(
      'admission',
      'Execution limit reached',
      'Reduce the workflow or idea before a deliberate new submission. No execution was registered.',
    );
  if (code === 'execution-capacity')
    return feedback(
      'admission',
      'Execution capacity occupied',
      'Another execution is active. Nothing was queued; try deliberately after it finishes.',
    );
  if (code === 'submission-conflict')
    return feedback(
      'submission',
      'Submission identity conflict',
      'This identity belongs to different input. Do not retry it with changed content.',
    );
  if (code === 'submission-pending')
    return feedback(
      'submission',
      'Submission already registered',
      'Retrieve the known run ID; do not create a replacement submission.',
    );
  if (code === 'stale-workflow')
    return feedback(
      'revision',
      'Saved revision changed',
      'Preserve your draft and deliberately reload or save the current revision before running.',
    );
  if (code === 'storage-failure')
    return feedback(
      'storage',
      'Server storage unavailable',
      operation === 'submit-run'
        ? 'A run may be registered. Recover only with the original submission identity and remaining budget.'
        : 'Your input is retained. The operation is not confirmed; retry deliberately.',
    );
  if (code === 'invalid-stored-data')
    return feedback(
      'record',
      'Stored record is invalid',
      'The record was not accepted. Keep your current draft while the stored data is reviewed.',
    );
  if (code === 'not-found')
    return feedback(
      'record',
      'Record not found',
      'Check the saved identity or run ID; no terminal execution outcome can be inferred.',
    );
  if (code === 'invalid-input' || failure?.kind === 'invalid-input')
    return feedback('input', 'Input rejected', 'Check the requested values before trying again.');
  const recovery =
    operation === 'submit-run'
      ? 'A run may exist. Use Recover submission with the original identity if its budget remains.'
      : operation === 'load-run'
        ? 'Execution status is unknown. Retry result for the same run within its budget.'
        : 'Previously accepted values and input are retained. Retry deliberately; freshness is not confirmed.';
  if (failure?.kind === 'transport')
    return feedback('connection', 'Service connection unavailable', recovery);
  if (failure instanceof RunServiceFailure && failure.kind === 'timeout')
    return feedback('waiting', 'Service wait expired', recovery);
  if (failure?.kind === 'invalid-response')
    return feedback('confirmation', 'Response not confirmed', recovery);
  return feedback(
    'service',
    'Service operation not confirmed',
    'Keep your current work. No automatic retry was started.',
  );
}
