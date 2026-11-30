import {
  provideTestWorkspaceAccess,
  testRecoveryKey as workflowRecoveryKey,
} from '../../workspace-access/access.testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { WorkflowEditor } from '../workflow-editor';
import { WorkflowEditorState } from './workflow-editor-state';
import { editorRequestContextSchema } from './editor-request-context.schema';
import {
  assessEditorCompletion,
  type CapturedRequest,
  type RequestExpectation,
  type SubmissionExpectation,
} from './editor-service-completion';
import { savedWorkflowSchema } from '../persistence/saved-workflow.schema';
import { workflowRunSchema } from '../runs/workflow-run.schema';
import fixtures from '../../../../fixtures/ch12-runs.json';

const saved = () => savedWorkflowSchema.parse(fixtures.initial.snapshot.workflow);
const submission = (): SubmissionExpectation & {
  receipt: NonNullable<SubmissionExpectation['receipt']>;
} => ({
  workflow: saved(),
  request: {
    submissionId: '00000000-0000-4000-8000-000000000001',
    workflowId: saved().draft.id,
    workflowRevision: saved().revision,
    idea: fixtures.approved.snapshot.idea,
  },
  receipt: { runId: fixtures.approved.id, executor: 'educational-v1', status: 'completed' },
});
function capture(expectation: RequestExpectation): CapturedRequest {
  const state = TestBed.runInInjectionContext(() => new WorkflowEditorState());
  return state.startRequest('Test operation', expectation)!;
}
function assess(origin: CapturedRequest, value: unknown) {
  return assessEditorCompletion(
    structuredClone(origin),
    origin,
    { kind: 'success', value },
    origin.context.editingSessionId,
  );
}
beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('Completion identity and expectations', () => {
  it.each(['success', 'failure'] as const)(
    'ignores obsolete %s without changing a newer pending operation',
    (kind) => {
      const state = TestBed.runInInjectionContext(() => new WorkflowEditorState());
      const old = state.startRequest('Old load', { operation: 'load-library' })!;
      state.finishRequest(old, { kind: 'success', value: { personas: [], workflows: [] } });
      state.startRequest('New load', { operation: 'load-library' });
      state.announce('New feedback');
      const outcome =
        kind === 'success'
          ? { kind: 'success' as const, value: { personas: [], workflows: [] } }
          : { kind: 'failure' as const, error: new Error('Old failure') };
      expect(state.finishRequest(old, outcome).kind).toBe('ignored');
      expect(state.busy()).toBe('New load');
      expect(state.notice()).toBe('New feedback');
      expect(state.serviceError()).toBe('');
    },
  );
  it('ignores another session and a destroyed instance before publishing values', () => {
    const origin = capture({ operation: 'load-library' });
    const outcome = { kind: 'success' as const, value: { personas: [], workflows: [] } };
    expect(assessEditorCompletion(origin, origin, outcome, crypto.randomUUID()).kind).toBe(
      'ignored',
    );
    expect(
      assessEditorCompletion(origin, origin, outcome, origin.context.editingSessionId, false).kind,
    ).toBe('ignored');
  });
  it('enforces operation-specific context fields and paired follow-up identity', () => {
    const origin = capture({ operation: 'load-library' });
    expect(
      editorRequestContextSchema.safeParse({ ...origin.context, workflowId: 'unexpected' }).success,
    ).toBe(false);
    expect(
      editorRequestContextSchema.safeParse({
        ...origin.context,
        operation: 'submit-run',
        workflowId: 'one',
      }).success,
    ).toBe(false);
    expect(
      editorRequestContextSchema.safeParse({
        ...origin.context,
        operation: 'load-run',
        runId: fixtures.approved.id,
        workflowId: 'one',
      }).success,
    ).toBe(false);
  });
  it('rejects same-ID save content and accepts actual transport normalization', () => {
    const graph = saved().draft;
    const origin = capture({
      operation: 'save-workflow',
      draft: { ...graph, name: '  Normalized name  ' },
    });
    expect(assess(origin, { draft: { ...graph, name: 'Wrong name' }, revision: 'new' }).kind).toBe(
      'invalid',
    );
    expect(
      assess(origin, { revision: 'new', draft: { ...graph, name: 'Normalized name' } }).kind,
    ).toBe('accepted');
  });
  it('rejects changed confirmed persona contents despite a stable identity', () => {
    const persona = fixtures.initial.snapshot.personas[0];
    const origin = capture({ operation: 'save-persona', persona });
    expect(assess(origin, { ...persona, instructions: 'Unexpected instructions' }).kind).toBe(
      'invalid',
    );
    expect(assess(origin, { ...persona }).kind).toBe('accepted');
  });
  it('rejects a structurally valid run with another revision', () => {
    const origin = capture({
      operation: 'load-run',
      runId: fixtures.approved.id,
      submission: submission(),
    });
    const record = structuredClone(fixtures.approved);
    record.snapshot.workflow.revision = 'other-revision';
    expect(workflowRunSchema.safeParse(record).success).toBe(true);
    expect(assess(origin, record).kind).toBe('invalid');
  });
  it('rejects a structurally valid outcome produced from another idea', () => {
    const origin = capture({
      operation: 'load-run',
      runId: fixtures.approved.id,
      submission: submission(),
    });
    const record = { ...structuredClone(fixtures.revision), id: fixtures.approved.id };
    expect(workflowRunSchema.safeParse(record).success).toBe(true);
    expect(assess(origin, record).kind).toBe('invalid');
  });
  it('rejects changed declared graph content even if its revision matches', () => {
    const origin = capture({
      operation: 'load-run',
      runId: fixtures.approved.id,
      submission: submission(),
    });
    const record = structuredClone(fixtures.approved);
    record.snapshot.workflow.draft.nodes[0].label = 'Another label';
    expect(workflowRunSchema.safeParse(record).success).toBe(true);
    expect(assess(origin, record).kind).toBe('invalid');
  });
  it('rejects a valid failed record inconsistent with a completed receipt', () => {
    const origin = capture({
      operation: 'load-run',
      runId: fixtures.approved.id,
      submission: submission(),
    });
    const base = structuredClone(fixtures.approved);
    const error = { code: 'execution-failed', message: 'Controlled failure', nodeId: 'input' };
    const record = {
      ...base,
      status: 'failed',
      error,
      nodeResults: base.nodeResults.map((step) =>
        step.nodeId === 'input'
          ? { nodeId: 'input', status: 'failed', input: { idea: base.snapshot.idea }, error }
          : { nodeId: step.nodeId, status: 'skipped', reason: 'execution-stopped' },
      ),
    };
    expect(workflowRunSchema.safeParse(record).success).toBe(true);
    expect(assess(origin, record).kind).toBe('invalid');
  });
  it('accepts a historical record of another workflow without submission constraints', () => {
    const origin = capture({ operation: 'load-run', runId: fixtures.approved.id });
    const record = structuredClone(fixtures.approved);
    record.snapshot.workflow.draft.id = 'another-workflow';
    expect(workflowRunSchema.safeParse(record).success).toBe(true);
    expect(assess(origin, record).kind).toBe('accepted');
  });
  it('does not compare server-captured persona instructions to a current library', () => {
    const origin = capture({
      operation: 'load-run',
      runId: fixtures.approved.id,
      submission: submission(),
    });
    const record = structuredClone(fixtures.approved);
    record.snapshot.personas[0].instructions = 'Current saved instructions at capture';
    expect(workflowRunSchema.safeParse(record).success).toBe(true);
    expect(assess(origin, record).kind).toBe('accepted');
  });
  it('retains the GET pending state when a completed POST callback arrives', () => {
    const state = TestBed.runInInjectionContext(() => new WorkflowEditorState());
    const sent = submission();
    const post = state.startRequest('Submitting run', {
      operation: 'submit-run',
      workflow: sent.workflow,
      request: sent.request,
    })!;
    state.finishRequest(post, { kind: 'success', value: sent.receipt });
    state.receiptLoaded(sent.receipt, sent);
    state.startRequest('Loading run', state.retrievalExpectation(sent.receipt.runId));
    expect(state.finishRequest(post, { kind: 'success', value: sent.receipt }).kind).toBe(
      'ignored',
    );
    expect(state.busy()).toBe('Loading run');
    expect(state.receipt()).toEqual(sent.receipt);
  });
});

describe('HTTP completion integration', () => {
  beforeEach(() =>
    TestBed.configureTestingModule({
      imports: [WorkflowEditor],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    }),
  );
  afterEach(() => TestBed.inject(HttpTestingController).verify());
  function setup() {
    const fixture = TestBed.createComponent(WorkflowEditor);
    fixture.detectChanges();
    const http = TestBed.inject(HttpTestingController);
    http
      .expectOne('/api/workflow-library')
      .flush({ personas: fixtures.initial.snapshot.personas, workflows: [saved()] });
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const button = (label: string) =>
      [...el.querySelectorAll('button')].find((b) => b.textContent?.trim() === label)!;
    const click = (label: string) => {
      button(label).click();
      fixture.detectChanges();
    };
    const fill = (id: string, value: string) => {
      const input = el.querySelector<HTMLInputElement>('#' + id)!;
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      if (id === 'workflow-name') input.dispatchEvent(new Event('blur'));
      fixture.detectChanges();
    };
    const state = fixture.debugElement.injector.get(WorkflowEditorState);
    click(saved().draft.name);
    return { fixture, http, el, state, click, fill, button };
  }
  it('keeps frame, baseline, history and recovery after a same-ID content mismatch', () => {
    const { fixture, http, el, state, click, fill } = setup();
    fill('workflow-name', 'Keep my changes');
    const before = structuredClone(state.session());
    const recovery = localStorage.getItem(workflowRecoveryKey);
    click('Save Workflow');
    const pending = http.expectOne('/api/workflows/product-plan');
    pending.flush({
      draft: { ...pending.request.body, name: 'Unexpected server content' },
      revision: 'other',
    });
    fixture.detectChanges();
    expect(state.session()).toEqual(before);
    expect(localStorage.getItem(workflowRecoveryKey)).toBe(recovery);
    expect(el.textContent).toContain('does not match the captured operation');
  });
  it('retains matching submission expectations for GET-only retry after a mismatch', () => {
    const { fixture, http, state, click, fill } = setup();
    fill('run-idea', fixtures.approved.snapshot.idea);
    click('Run Saved Workflow');
    const pendingPost = http.expectOne('/api/workflow-runs');
    pendingPost.flush(submission().receipt);
    const wrong = structuredClone(fixtures.approved);
    wrong.snapshot.workflow.revision = 'wrong-revision';
    http.expectOne('/api/workflow-runs/' + fixtures.approved.id).flush(wrong);
    fixture.detectChanges();
    expect(state.run()).toBeNull();
    expect(state.receipt()).toEqual(submission().receipt);
    click('Retry result');
    http.expectNone('/api/workflow-runs');
    http.expectOne('/api/workflow-runs/' + fixtures.approved.id).flush({
      ...fixtures.approved,
      submission: {
        workspaceId: 'test-workspace',
        principalId: 'local-operator',
        submissionId: pendingPost.request.body.submissionId,
      },
    });
    fixture.detectChanges();
    expect(state.run()!.id).toBe(fixtures.approved.id);
  });
  it('shows an invalid requested UUID without issuing an HTTP request', () => {
    const { http, state, click, fill, el } = setup();
    fill('run-id', 'not-a-uuid');
    click('Load Run');
    http.expectNone((r) => r.url.startsWith('/api/workflow-runs'));
    expect(state.busy()).toBe('');
    expect(el.textContent).toContain('Provide a valid run UUID.');
  });
  it('keeps a changed graph and recovery record while inspecting historical labels', () => {
    const { fixture, http, el, state, click, fill } = setup();
    el.querySelector<HTMLElement>('[data-node-id="review"]')!.click();
    fixture.detectChanges();
    fill('node-label', 'New Reviewer');
    click('Apply Node Settings');
    const before = structuredClone(state.session());
    const recovery = localStorage.getItem(workflowRecoveryKey);
    fill('run-id', fixtures.approved.id);
    click('Load Run');
    http.expectOne('/api/workflow-runs/' + fixtures.approved.id).flush(fixtures.approved);
    fixture.detectChanges();
    expect(state.session()).toEqual(before);
    expect(localStorage.getItem(workflowRecoveryKey)).toBe(recovery);
    expect(state.snapshotDiffers()).toBe(true);
    expect(el.textContent).toContain('recorded results belong to their saved snapshot');
  });
});

beforeEach(() => TestBed.configureTestingModule({ providers: [provideTestWorkspaceAccess()] }));
