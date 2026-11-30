import type { AgentPersona } from '../agent-persona';
import {
  persistedDraftSchema,
  savedWorkflowSchema,
  type SavedWorkflow,
} from '../persistence/saved-workflow.schema';
import {
  persistedPersonaSchema,
  workflowLibrarySchema,
} from '../persistence/workflow-library.schema';
import {
  workflowRunRequestSchema,
  type WorkflowRunRequest,
} from '../runs/workflow-run-request.schema';
import { workflowRunSchema } from '../runs/workflow-run.schema';
import {
  workflowRunReceiptSchema,
  type WorkflowRunReceipt,
} from '../runs/workflow-run-receipt.schema';
import type { WorkflowDraft } from '../workflow-draft';
import type { EditorRequestContext } from './editor-request-context';
import { editorRequestContextSchema } from './editor-request-context.schema';
import { sameDraft } from './workflow-editing-transitions';

export interface SubmissionExpectation {
  workflow: SavedWorkflow;
  request: WorkflowRunRequest;
  receipt?: WorkflowRunReceipt;
  scope?: { workspaceId: string; principalId: string };
}
export type RequestExpectation =
  | { operation: 'load-library' }
  | { operation: 'save-persona'; persona: AgentPersona }
  | { operation: 'save-workflow'; draft: WorkflowDraft }
  | { operation: 'submit-run'; workflow: SavedWorkflow; request: WorkflowRunRequest }
  | { operation: 'load-run'; runId: string; submission?: SubmissionExpectation };
export interface CapturedRequest {
  context: EditorRequestContext;
  expectation: RequestExpectation;
}
export type ServiceOutcome =
  { kind: 'success'; value: unknown } | { kind: 'failure'; error: unknown };
export type CompletionDecision =
  | { kind: 'ignored' }
  | { kind: 'invalid'; message: string }
  | { kind: 'accepted'; outcome: ServiceOutcome };

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value)
        .filter(([, v]) => v !== undefined)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => [k, canonical(v)]),
    );
  return value;
}
function sameValues(a: unknown, b: unknown): boolean {
  return JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
}

export function assessEditorCompletion(
  active: CapturedRequest | null,
  origin: CapturedRequest,
  outcome: ServiceOutcome,
  editingSessionId: string,
  alive = true,
): CompletionDecision {
  if (
    !alive ||
    !active ||
    origin.context.requestId !== active.context.requestId ||
    origin.context.editingSessionId !== editingSessionId ||
    !sameValues(origin.context, active.context)
  )
    return { kind: 'ignored' };
  const invalid = (message: string): CompletionDecision => ({ kind: 'invalid', message });
  if (
    !editorRequestContextSchema.safeParse(origin.context).success ||
    origin.expectation.operation !== origin.context.operation
  )
    return invalid('The service operation context is invalid.');
  if (outcome.kind === 'failure') return { kind: 'accepted', outcome };
  const expected = origin.expectation;
  let matches = false;
  switch (expected.operation) {
    case 'load-library':
      matches = workflowLibrarySchema.safeParse(outcome.value).success;
      break;
    case 'save-workflow': {
      const sent = persistedDraftSchema.safeParse(expected.draft);
      const received = savedWorkflowSchema.safeParse(outcome.value);
      matches =
        sent.success &&
        received.success &&
        received.data.draft.id === origin.context.workflowId &&
        sameDraft(sent.data, received.data.draft);
      break;
    }
    case 'save-persona': {
      const sent = persistedPersonaSchema.safeParse(expected.persona);
      const received = persistedPersonaSchema.safeParse(outcome.value);
      matches =
        sent.success &&
        received.success &&
        received.data.id === origin.context.personaId &&
        sameValues(sent.data, received.data);
      break;
    }
    case 'submit-run':
      matches = workflowRunReceiptSchema.safeParse(outcome.value).success;
      break;
    case 'load-run': {
      const received = workflowRunSchema.safeParse(outcome.value);
      if (!received.success || received.data.id !== expected.runId) break;
      matches = true;
      if (expected.submission) {
        const { workflow, request, receipt, scope } = expected.submission;
        const normalized = workflowRunRequestSchema.safeParse(request);
        const record = received.data;
        matches =
          normalized.success &&
          record.snapshot.workflow.draft.id === normalized.data.workflowId &&
          record.snapshot.workflow.revision === normalized.data.workflowRevision &&
          sameDraft(record.snapshot.workflow.draft, workflow.draft) &&
          record.snapshot.idea === normalized.data.idea &&
          (!scope ||
            (record.submission?.submissionId === normalized.data.submissionId &&
              record.submission.workspaceId === scope.workspaceId &&
              record.submission.principalId === scope.principalId)) &&
          (!receipt ||
            (record.executor === receipt.executor &&
              record.status === receipt.status &&
              record.id === receipt.runId));
      }
      break;
    }
  }
  return matches
    ? { kind: 'accepted', outcome }
    : invalid('The service response does not match the captured operation.');
}
