import fixtures from '../../../../fixtures/ch12-runs.json';
import { savedWorkflowSchema } from '../persistence/saved-workflow.schema';
import { TestBed } from '@angular/core/testing';
import { classifyServiceFeedback } from './service-feedback';
import { PersistenceFailure } from '../persistence/persistence-error.schema';
import { RunServiceFailure } from '../runs/run-service-error.schema';
import { WorkflowEditorState } from '../state/workflow-editor-state';
import { provideTestWorkspaceAccess } from '../../workspace-access/access.testing';

describe('accepted service feedback boundaries', () => {
  it('distinguishes connection loss, client waiting, invalid confirmation and recorded execution', () => {
    const connection = classifyServiceFeedback(
      'load-run',
      new RunServiceFailure('transport', 'Unavailable'),
    );
    const waiting = classifyServiceFeedback(
      'load-run',
      new RunServiceFailure('timeout', 'Wait elapsed'),
    );
    const malformed = classifyServiceFeedback(
      'load-run',
      new RunServiceFailure('invalid-response', 'Invalid'),
    );
    expect([connection.category, waiting.category, malformed.category]).toEqual([
      'connection',
      'waiting',
      'confirmation',
    ]);
    for (const item of [connection, waiting, malformed]) {
      expect(item.hint).toContain('Execution status is unknown');
      expect(item.title).not.toContain('execution failure');
    }
  });
  it('retains uncertainty and same identity for failed submission storage or confirmation', () => {
    const storage = classifyServiceFeedback(
      'submit-run',
      new RunServiceFailure('server', 'Storage failed', {
        code: 'storage-failure',
        message: 'Storage failed',
      }),
    );
    const invalid = classifyServiceFeedback(
      'submit-run',
      new RunServiceFailure('invalid-response', 'Invalid receipt'),
    );
    expect(storage.category).toBe('storage');
    expect(storage.hint).toContain('original submission identity');
    expect(invalid.hint).toContain('original identity');
  });
  it('distinguishes denied capability and admission from uncertain transport', () => {
    const denied = classifyServiceFeedback(
      'save-workflow',
      new PersistenceFailure('server', 'Denied', { code: 'forbidden', message: 'Denied' }),
    );
    const capacity = classifyServiceFeedback(
      'submit-run',
      new RunServiceFailure('server', 'Busy', { code: 'execution-capacity', message: 'Busy' }),
    );
    const limit = classifyServiceFeedback(
      'submit-run',
      new RunServiceFailure('server', 'Large', { code: 'execution-limit', message: 'Large' }),
    );
    expect(denied.category).toBe('access');
    expect(denied.hint).toContain('draft is retained');
    expect(capacity.hint).toContain('Nothing was queued');
    expect(limit.hint).toContain('No execution was registered');
  });
  it('uses safe local metadata for unknown exceptions rather than exception diagnostics', () => {
    const feedback = classifyServiceFeedback(
      'load-library',
      new Error('synthetic-secret-diagnostic'),
    );
    expect(JSON.stringify(feedback)).not.toContain('synthetic-secret');
    expect(feedback.category).toBe('service');
  });
  it('failure presentation changes no editing frame, history, baseline or recovery, and clears at the next request', () => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [provideTestWorkspaceAccess()] });
    const state = TestBed.runInInjectionContext(() => new WorkflowEditorState());
    state.openWorkflow(savedWorkflowSchema.parse(fixtures.initial.snapshot.workflow));
    expect(state.applyEdit({ kind: 'rename', name: 'Accepted unfinished changes' })).toBe(true);
    const before = structuredClone(state.session());
    expect(before.undo.length).toBeGreaterThan(0);
    const storage = JSON.stringify(Object.entries(localStorage));
    const origin = state.startRequest('Loading library', { operation: 'load-library' })!;
    const error = new PersistenceFailure('transport', 'Unavailable');
    expect(state.finishRequest(origin, { kind: 'failure', error }).kind).toBe('accepted');
    state.requestFailed(error.message, classifyServiceFeedback('load-library', error));
    expect(state.session()).toEqual(before);
    expect(JSON.stringify(Object.entries(localStorage))).toBe(storage);
    expect(state.serviceFeedback()?.category).toBe('connection');
    state.startRequest('New load', { operation: 'load-library' });
    expect(state.serviceFeedback()).toBeNull();
  });
  it('obsolete failure completion cannot replace newer feedback', () => {
    TestBed.configureTestingModule({ providers: [provideTestWorkspaceAccess()] });
    const state = TestBed.runInInjectionContext(() => new WorkflowEditorState());
    const old = state.startRequest('Old', { operation: 'load-library' })!;
    state.finishRequest(old, { kind: 'failure', error: new Error('Old') });
    const current = state.startRequest('Current', { operation: 'load-library' })!;
    state.finishRequest(current, { kind: 'failure', error: new Error('Current') });
    const feedback = classifyServiceFeedback(
      'load-library',
      new PersistenceFailure('transport', 'Current'),
    );
    state.requestFailed('Current', feedback);
    expect(state.finishRequest(old, { kind: 'failure', error: new Error('Old') }).kind).toBe(
      'ignored',
    );
    expect(state.serviceFeedback()).toEqual(feedback);
    expect(state.serviceError()).toBe('Current');
  });
});
