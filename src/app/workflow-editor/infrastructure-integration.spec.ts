import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { WorkflowEditor } from './workflow-editor';
import { WorkflowEditorState } from './state/workflow-editor-state';
import { WorkspaceAccess } from '../workspace-access/workspace-access';
import { provideTestWorkspaceAccess, testRecoveryKey } from '../workspace-access/access.testing';
import fixtures from '../../../fixtures/ch12-runs.json';
import { workflowRunSchema } from './runs/workflow-run.schema';

beforeEach(() => {
  localStorage.clear();
  TestBed.configureTestingModule({
    imports: [WorkflowEditor],
    providers: [
      provideTestWorkspaceAccess(),
      provideHttpClient(),
      provideHttpClientTesting(),
      provideRouter([]),
    ],
  });
});
afterEach(() => {
  TestBed.inject(HttpTestingController).verify();
  vi.useRealTimers();
  vi.restoreAllMocks();
  localStorage.clear();
});
function setup() {
  const fixture = TestBed.createComponent(WorkflowEditor);
  const http = TestBed.inject(HttpTestingController);
  fixture.detectChanges();
  http.expectOne('/api/workflow-library').flush({
    personas: fixtures.initial.snapshot.personas,
    workflows: [fixtures.initial.snapshot.workflow],
  });
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const button = (name: string) => {
    const b = [...el.querySelectorAll('button')].find((x) => x.textContent?.trim() === name);
    if (!b) throw Error('Missing button ' + name);
    return b;
  };
  const click = (name: string) => {
    button(name).click();
    fixture.detectChanges();
  };
  const fill = (id: string, value: string) => {
    const input = el.querySelector<HTMLInputElement>('#' + id)!;
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    if (id === 'workflow-name') input.dispatchEvent(new Event('blur'));
    fixture.detectChanges();
  };
  click('Product plan');
  return {
    fixture,
    http,
    el,
    button,
    click,
    fill,
    state: fixture.debugElement.injector.get(WorkflowEditorState),
  };
}
it('POST wait expiry leaves execution unknown and permits only one identical explicit recovery', async () => {
  const x = setup();
  vi.useFakeTimers();
  x.fill('run-idea', fixtures.approved.snapshot.idea);
  x.click('Run Saved Workflow');
  const first = x.http.expectOne('/api/workflow-runs');
  const frozen = structuredClone(first.request.body);
  await vi.advanceTimersByTimeAsync(130000);
  x.fixture.detectChanges();
  expect(first.cancelled).toBe(true);
  expect(x.state.run()).toBeNull();
  expect(x.state.receipt()).toBeNull();
  expect(x.el.textContent).toContain('Service wait expired');
  expect(x.el.textContent).not.toContain('execution-timeout');
  expect(x.button('Run Saved Workflow').disabled).toBe(true);
  x.http.expectNone('/api/workflow-runs');
  x.fill('run-idea', 'Changed after waiting');
  x.click('Recover submission');
  const recovery = x.http.expectOne('/api/workflow-runs');
  expect(recovery.request.body).toEqual(frozen);
  await vi.advanceTimersByTimeAsync(130000);
  x.fixture.detectChanges();
  expect(x.button('Recover submission').disabled).toBe(true);
  expect(x.el.textContent).toContain('budget exhausted');
  x.click('Recover submission');
  x.http.expectNone('/api/workflow-runs');
});
it('pending recovery retains scoped submission expectations without fabricating a terminal receipt', () => {
  const x = setup();
  x.fill('run-idea', fixtures.approved.snapshot.idea);
  x.click('Run Saved Workflow');
  const post = x.http.expectOne('/api/workflow-runs');
  const request = post.request.body;
  post.flush(
    {
      code: 'submission-pending',
      message: 'The original run is registered.',
      runId: fixtures.initial.id,
    },
    { status: 409, statusText: 'Conflict' },
  );
  const pending = {
    ...structuredClone(fixtures.initial),
    snapshot: { ...structuredClone(fixtures.approved.snapshot) },
    submission: {
      workspaceId: 'test-workspace',
      principalId: 'local-operator',
      submissionId: request.submissionId,
    },
  };
  x.http.expectOne('/api/workflow-runs/' + fixtures.initial.id).flush({
    ...pending,
    submission: { ...pending.submission, submissionId: crypto.randomUUID() },
  });
  x.fixture.detectChanges();
  expect(x.state.run()).toBeNull();
  expect(x.state.receipt()).toBeNull();
  expect(x.el.textContent).toContain('does not match the captured operation');
  x.click('Retry result');
  x.http.expectNone('/api/workflow-runs');
  x.http.expectOne('/api/workflow-runs/' + fixtures.initial.id).flush(pending);
  x.fixture.detectChanges();
  expect(x.state.run()?.status).toBe('running');
  expect(x.state.receipt()).toBeNull();
  expect(x.button('Retry result').disabled).toBe(false);
});
it('cancelled operator Lock preserves grant, applied history, form input and recovery bytes', () => {
  const x = setup();
  x.fill('workflow-name', 'Operator applied changes');
  x.el.querySelector<HTMLElement>('[data-node-id="review"]')!.click();
  x.fixture.detectChanges();
  x.fill('node-label', 'Unapplied operator label');
  const frame = structuredClone(x.state.session());
  expect(frame.undo.length).toBeGreaterThan(0);
  const stored = localStorage.getItem(testRecoveryKey);
  const access = TestBed.inject(WorkspaceAccess);
  const epoch = access.epoch();
  const lock = vi.spyOn(access, 'lock');
  vi.spyOn(window, 'confirm').mockReturnValue(false);
  x.click('Lock workspace');
  expect(lock).not.toHaveBeenCalled();
  expect(access.active()).toBe(true);
  expect(access.epoch()).toBe(epoch);
  expect(x.state.session()).toEqual(frame);
  expect(localStorage.getItem(testRecoveryKey)).toBe(stored);
  expect(x.el.querySelector<HTMLInputElement>('#node-label')!.value).toBe(
    'Unapplied operator label',
  );
});
it('controlled provider record is explicitly labeled and is distinct from unavailable retrieval', () => {
  const x = setup();
  x.fill('run-id', fixtures.initial.id);
  x.click('Load Run');
  const record = {
    ...fixtures.initial,
    status: 'failed',
    error: { code: 'provider-failure', message: 'Controlled adapter classification fixture.' },
    nodeResults: fixtures.initial.snapshot.workflow.draft.nodes.map((node) => ({
      nodeId: node.id,
      status: 'skipped',
      reason: 'execution-stopped',
    })),
  };
  x.http.expectOne('/api/workflow-runs/' + fixtures.initial.id).flush(record);
  x.fixture.detectChanges();
  expect(x.el.querySelector('[data-controlled-provider]')?.textContent).toContain(
    'Controlled provider failure demonstration',
  );
  expect(x.el.querySelector('[data-feedback-category]')).toBeNull();
  x.click('Load Run');
  x.http.expectOne('/api/workflow-runs/' + fixtures.initial.id).error(new ProgressEvent('error'));
  x.fixture.detectChanges();
  expect(x.el.textContent).toContain('Execution status is unknown');
  expect(x.state.run()).toBeNull();
  expect(x.state.runId()).toBe(fixtures.initial.id);
  expect(x.el.querySelector('[data-controlled-provider]')).toBeNull();
});

// Controlled Claude records exercise the real HTTP-service/schema/component boundary.
function controlledClaudeRecord() {
  const source = structuredClone(fixtures.approved);
  const agents = new Set(
    source.snapshot.workflow.draft.nodes.filter((n) => n.kind === 'agent').map((n) => n.id),
  );
  return workflowRunSchema.parse({
    ...source,
    executor: 'adk-kitana-claude-v1',
    runtime: {
      provider: 'claude',
      requestedModel: 'sonnet',
      adkVersion: '2.3.0',
      kitanaAdkVersion: '0.1.11',
      kitanaCoreVersion: '0.1.8',
      claudeCliVersion: '2.1.239',
      nodeVersion: '26.8.1',
    },
    snapshot: {
      ...source.snapshot,
      personas: source.snapshot.personas.map((p) => ({
        ...p,
        modelProfile: { provider: 'claude', model: 'sonnet' },
      })),
    },
    nodeResults: source.nodeResults.map((n) => ({
      ...n,
      ...(agents.has(n.nodeId) && n.status === 'completed'
        ? { reportedModels: ['controlled-' + n.nodeId] }
        : {}),
    })),
  });
}
function selectRecorded(x: ReturnType<typeof setup>, id: string) {
  const select = x.el.querySelector<HTMLSelectElement>('#run-step')!;
  select.value = id;
  select.dispatchEvent(new Event('change', { bubbles: true }));
  x.fixture.detectChanges();
}
function loadControlled(
  x: ReturnType<typeof setup>,
  record: ReturnType<typeof controlledClaudeRecord>,
) {
  x.fill('run-id', record.id);
  x.click('Load Run');
  x.http.expectOne('/api/workflow-runs/' + record.id).flush(record);
  x.fixture.detectChanges();
}
it('Claude inspection renders recorded metadata and changes result selection without HTTP or editor selection changes', () => {
  const x = setup(),
    record = controlledClaudeRecord();
  x.el.querySelector<HTMLElement>('[data-node-id="plan"]')!.click();
  x.fixture.detectChanges();
  loadControlled(x, record);
  const inspector = x.el.querySelector('.inspector')!;
  expect(inspector.textContent).toContain('adk-kitana-claude-v1');
  expect(inspector.textContent).toContain('Provider: claude');
  expect(inspector.textContent).toContain('Requested model: sonnet');
  for (const id of ['plan', 'review']) {
    selectRecorded(x, id);
    const output = inspector.querySelectorAll('pre');
    expect(JSON.parse(output[output.length - 1].textContent!)).toEqual(
      record.nodeResults.find((n) => n.nodeId === id)!.output,
    );
    expect(inspector.textContent).toContain('Reported models: controlled-' + id);
    expect(x.state.selectedId()).toBe('plan');
  }
  x.http.expectNone((request) => request.url.startsWith('/api/'));
});
it('Claude inspection preserves an applied edited draft and uses recorded labels with snapshot context', () => {
  const x = setup(),
    record = controlledClaudeRecord();
  x.el.querySelector<HTMLElement>('[data-node-id="review"]')!.click();
  x.fixture.detectChanges();
  x.fill('node-label', 'Edited current Reviewer');
  x.click('Apply Node Settings');
  const before = structuredClone(x.state.session());
  loadControlled(x, record);
  selectRecorded(x, 'review');
  expect(x.state.session()).toEqual(before);
  expect(x.state.snapshotDiffers()).toBe(true);
  expect(x.el.querySelector('.snapshot-context')?.textContent).toContain(
    'belong to their saved snapshot',
  );
  expect(x.el.querySelector('.inspector h3')?.textContent).toContain(
    record.snapshot.workflow.draft.nodes.find((n) => n.id === 'review')!.label,
  );
  expect(x.el.querySelector('.inspector h3')?.textContent).not.toContain('Edited current Reviewer');
  expect(x.state.draft().nodes.find((n) => n.id === 'review')?.label).toBe(
    'Edited current Reviewer',
  );
  expect(x.state.run()?.snapshot).toEqual(record.snapshot);
});
it('invalid Claude metadata or mismatched identity clears the prior record and keeps explicit retrieval separate from submission', () => {
  for (const invalid of [
    (record: ReturnType<typeof controlledClaudeRecord>) => {
      delete record.runtime;
    },
    (record: ReturnType<typeof controlledClaudeRecord>) => {
      record.id = crypto.randomUUID();
    },
  ]) {
    const x = setup(),
      record = controlledClaudeRecord();
    loadControlled(x, record);
    x.click('Load Run');
    const corrupted = structuredClone(record);
    invalid(corrupted);
    x.http.expectOne('/api/workflow-runs/' + record.id).flush(corrupted);
    x.fixture.detectChanges();
    expect(x.state.run()).toBeNull();
    expect(x.state.runId()).toBe(record.id);
    expect(x.el.querySelector('[data-feedback-category="confirmation"]')).not.toBeNull();
    expect(x.el.querySelector('#run-step')).toBeNull();
    x.http.expectNone('/api/workflow-runs');
    x.fixture.destroy();
  }
});
it('Claude provider failure is a stored outcome with retained plan and no fabricated Reviewer output', () => {
  const x = setup(),
    record = controlledClaudeRecord();
  const error = {
    code: 'provider-failure' as const,
    message: 'Controlled fixture: Reviewer failed.',
    nodeId: 'review',
  };
  record.status = 'failed';
  record.error = error;
  record.nodeResults = record.nodeResults.map((n) =>
    ['input', 'plan'].includes(n.nodeId)
      ? n
      : n.nodeId === 'review'
        ? {
            nodeId: 'review',
            status: 'failed',
            input: { plan: record.nodeResults.find((p) => p.nodeId === 'plan')!.output!.plan! },
            error,
          }
        : { nodeId: n.nodeId, status: 'skipped', reason: 'execution-stopped' },
  );
  workflowRunSchema.parse(record);
  loadControlled(x, record);
  selectRecorded(x, 'review');
  expect(x.el.querySelector('[data-recorded-failure]')?.textContent).toContain('provider-failure');
  expect(x.el.querySelector('[data-controlled-provider]')).toBeNull();
  expect(x.el.querySelector('[data-feedback-category]')).toBeNull();
  expect([...x.el.querySelectorAll('.inspector h4')].map((n) => n.textContent)).not.toContain(
    'Output',
  );
  selectRecorded(x, 'plan');
  expect(x.el.querySelector('.inspector')?.textContent).toContain(
    'Reported models: controlled-plan',
  );
  expect(x.state.run()?.status).toBe('failed');
});
it('a Claude receipt cannot confirm an educational record returned by the follow-up GET', () => {
  const x = setup(),
    record = controlledClaudeRecord();
  x.fill('run-idea', record.snapshot.idea);
  x.click('Run Saved Workflow');
  const post = x.http.expectOne('/api/workflow-runs'),
    request = post.request.body;
  post.flush({ runId: record.id, executor: 'adk-kitana-claude-v1', status: 'completed' });
  x.http.expectOne('/api/workflow-runs/' + record.id).flush({
    ...structuredClone(fixtures.approved),
    submission: {
      workspaceId: 'test-workspace',
      principalId: 'local-operator',
      submissionId: request.submissionId,
    },
  });
  x.fixture.detectChanges();
  expect(x.state.run()).toBeNull();
  expect(x.state.receipt()?.executor).toBe('adk-kitana-claude-v1');
  expect(x.el.textContent).toContain('does not match the captured operation');
  x.http.expectNone('/api/workflow-runs');
});
it('Demo remains explicitly fixed data after Claude inspection and Load Run restores the validated record', () => {
  const x = setup(),
    record = controlledClaudeRecord();
  loadControlled(x, record);
  x.click('View Demo Run');
  const inspector = x.el.querySelector('.inspector')!;
  expect(inspector.textContent).toContain('Fixed demo data');
  expect(inspector.textContent).not.toContain('Claude Agent results');
  expect(inspector.textContent).not.toContain('Provider: claude');
  expect(x.state.inspectorMode()).toBe('demo');
  x.http.expectNone((request) => request.url.startsWith('/api/'));
  x.click('Load Run');
  x.http.expectOne('/api/workflow-runs/' + record.id).flush(record);
  x.fixture.detectChanges();
  expect(x.state.inspectorMode()).toBe('run');
  expect(x.state.run()?.id).toBe(record.id);
});
