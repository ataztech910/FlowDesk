import { WorkflowRunRetry } from './workflow-run-retry';
import { savedWorkflowSchema } from '../persistence/saved-workflow.schema';
import { workflowRunRequestSchema } from './workflow-run-request.schema';
import fixtures from '../../../../fixtures/ch12-runs.json';

describe('memory-only bounded run retry', () => {
  const workflow = () => savedWorkflowSchema.parse(fixtures.initial.snapshot.workflow);
  const request = () =>
    workflowRunRequestSchema.parse({
      submissionId: crypto.randomUUID(),
      workflowId: workflow().draft.id,
      workflowRevision: workflow().revision,
      idea: '  preserved idea  ',
    });
  it('freezes normalized input and permits two attempts only under the captured access epoch', () => {
    const retry = new WorkflowRunRetry();
    const sent = request();
    const saved = workflow();
    retry.begin(saved, sent, 4);
    sent.idea = 'Changed';
    saved.draft.name = 'Changed';
    expect(retry.submission()!.request.idea).toBe('preserved idea');
    expect(retry.submission()!.workflow.draft.name).toBe(workflow().draft.name);
    expect(retry.attemptPost(5)).toBe(false);
    expect(retry.postAttempts()).toBe(0);
    expect(retry.attemptPost(4)).toBe(true);
    expect(retry.attemptPost(4)).toBe(true);
    expect(retry.attemptPost(4)).toBe(false);
    expect(retry.submission()!.request.submissionId).toBe(sent.submissionId);
  });
  it('limits GET independently and resets only on deliberate inspection', () => {
    const retry = new WorkflowRunRetry();
    retry.inspect(fixtures.initial.id);
    expect(retry.attemptGet('another')).toBe(false);
    expect([1, 2, 3, 4].map(() => retry.attemptGet(fixtures.initial.id))).toEqual([
      true,
      true,
      true,
      false,
    ]);
    retry.inspect(fixtures.initial.id);
    expect(retry.attemptGet(fixtures.initial.id)).toBe(true);
    expect(retry.postAttempts()).toBe(0);
  });
  it('a new editor has no guessed submission identity or persisted retry budget', () => {
    const retry = new WorkflowRunRetry();
    expect(retry.submission()).toBeNull();
    expect(retry.attemptPost(0)).toBe(false);
  });
});
