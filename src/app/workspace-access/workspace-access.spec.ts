import { WorkspaceAccessPage } from './workspace-access-page';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient, withInterceptors, HttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter, Router } from '@angular/router';
import { WorkspaceAccess } from './workspace-access';
import { workspaceAccessInterceptor } from './workspace-access.interceptor';
import { workspaceAccessContextSchema, type WorkspaceAccessContext } from './access-context.schema';
import {
  WorkflowDraftRecoveryStorage,
  legacyWorkflowRecoveryKey,
  scopedWorkflowRecoveryKey,
} from '../workflow-editor/state/workflow-draft-recovery-storage';
import { WorkflowEditorState } from '../workflow-editor/state/workflow-editor-state';
import { savedWorkflowSchema } from '../workflow-editor/persistence/saved-workflow.schema';
import fixtures from '../../../fixtures/ch12-runs.json';
const scope = {
  workspaceId: 'test-workspace',
  principalId: 'local-operator' as const,
  canWrite: true,
  canRun: true,
};
const reader = { ...scope, principalId: 'local-reader' as const, canWrite: false, canRun: false };
const saved = () => savedWorkflowSchema.parse(fixtures.initial.snapshot.workflow);
const frame = () => ({ draft: saved().draft, selectedNodeId: 'review' });
const record = () => ({
  formatVersion: 'v2' as const,
  capturedAt: '2026-10-14T12:00:00.000Z',
  workspaceId: scope.workspaceId,
  principalId: scope.principalId,
  frame: frame(),
});
beforeEach(() => {
  localStorage.clear();
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(withInterceptors([workspaceAccessInterceptor])),
      provideHttpClientTesting(),
      provideRouter([]),
    ],
  });
  vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
});
afterEach(() => {
  TestBed.inject(HttpTestingController).verify();
  vi.restoreAllMocks();
  localStorage.clear();
});
function verify(value: WorkspaceAccessContext = scope) {
  const access = TestBed.inject(WorkspaceAccess);
  access.verify('synthetic-key').subscribe();
  TestBed.inject(HttpTestingController).expectOne('/api/workspace-access').flush(value);
  return access;
}
it('accepts only non-secret metadata with capabilities matching the verified principal', () => {
  expect(workspaceAccessContextSchema.safeParse({ ...reader, canWrite: true }).success).toBe(false);
  expect(
    workspaceAccessContextSchema.safeParse({ ...scope, credential: 'must-not-echo' }).success,
  ).toBe(false);
  const access = verify();
  expect(access.active()).toBe(true);
  expect(access.canWrite()).toBe(true);
  expect(access.epoch()).toBe(1);
  expect(localStorage.length).toBe(0);
});
it('rejects malformed metadata without establishing access', () => {
  const access = TestBed.inject(WorkspaceAccess);
  let failed = false;
  access.verify('synthetic-key').subscribe({ error: () => (failed = true) });
  TestBed.inject(HttpTestingController)
    .expectOne('/api/workspace-access')
    .flush({ ...scope, credential: 'unexpected' });
  expect(failed).toBe(true);
  expect(access.active()).toBe(false);
});
it('does not attach a credential to external URLs or lookalike paths', () => {
  verify();
  const http = TestBed.inject(HttpClient),
    control = TestBed.inject(HttpTestingController);
  for (const url of ['https://example.invalid/api/x', '/api-other/x', 'tasks.json']) {
    http.get(url).subscribe();
    const r = control.expectOne(url);
    expect(r.request.headers.has('Authorization')).toBe(false);
    r.flush({});
  }
  http.get('/api/workflow-library').subscribe();
  const r = control.expectOne('/api/workflow-library');
  expect(r.request.headers.get('Authorization')).toBe('Bearer synthetic-key');
  r.flush({});
});
it('a stale unauthorized response cannot suspend a newer verified epoch', () => {
  const access = verify(),
    http = TestBed.inject(HttpClient),
    control = TestBed.inject(HttpTestingController);
  http.get('/api/old').subscribe({ error: () => {} });
  const old = control.expectOne('/api/old');
  verify();
  old.flush(
    { code: 'unauthenticated', message: 'old' },
    { status: 401, statusText: 'Unauthorized' },
  );
  expect(access.active()).toBe(true);
  expect(access.epoch()).toBe(2);
});
it('an active 401 hides the grant and preserves only same-scope suspended applied work', () => {
  const access = verify();
  access.registerLossHandler(() => record());
  TestBed.inject(HttpClient)
    .get('/api/expired')
    .subscribe({ error: () => {} });
  TestBed.inject(HttpTestingController)
    .expectOne('/api/expired')
    .flush({}, { status: 401, statusText: 'Unauthorized' });
  expect(access.active()).toBe(false);
  expect(access.authorization()).toBeNull();
  expect(access.hasSuspended()).toBe(true);
  let failed = false;
  access.verify('another-key').subscribe({ error: () => (failed = true) });
  TestBed.inject(HttpTestingController).expectOne('/api/workspace-access').flush(reader);
  expect(failed).toBe(true);
  expect(access.active()).toBe(false);
  verify();
  expect(access.takeSuspended()).toEqual(record());
  expect(access.hasSuspended()).toBe(false);
});
it('403 leaves the verified grant intact', () => {
  const access = verify(reader);
  TestBed.inject(HttpClient)
    .put('/api/workflows/one', {})
    .subscribe({ error: () => {} });
  TestBed.inject(HttpTestingController)
    .expectOne('/api/workflows/one')
    .flush({ code: 'forbidden' }, { status: 403, statusText: 'Forbidden' });
  expect(access.active()).toBe(true);
  expect(access.canWrite()).toBe(false);
});
it('scoped storage checks both slot and embedded principal', () => {
  verify();
  const storage = TestBed.inject(WorkflowDraftRecoveryStorage);
  expect(storage.write(record()).ok).toBe(true);
  const key = scopedWorkflowRecoveryKey(scope.workspaceId, scope.principalId);
  localStorage.setItem(key, JSON.stringify({ ...record(), principalId: 'local-reader' }));
  expect(storage.read().kind).toBe('invalid');
  expect(storage.write({ ...record(), workspaceId: 'another-workspace' }).ok).toBe(false);
});
it('a reader cannot claim legacy work and does not overwrite the old slot', () => {
  verify(reader);
  const legacy = { formatVersion: 'v1', capturedAt: record().capturedAt, frame: frame() };
  const raw = JSON.stringify(legacy);
  localStorage.setItem(legacyWorkflowRecoveryKey, raw);
  const storage = TestBed.inject(WorkflowDraftRecoveryStorage);
  expect(storage.claimLegacy().ok).toBe(false);
  expect(storage.read().kind).toBe('empty');
  expect(localStorage.getItem(legacyWorkflowRecoveryKey)).toBe(raw);
});
it('operator claim validates the old frame and writes v2 before removing v1', () => {
  verify();
  localStorage.setItem(
    legacyWorkflowRecoveryKey,
    JSON.stringify({ formatVersion: 'v1', capturedAt: record().capturedAt, frame: frame() }),
  );
  const storage = TestBed.inject(WorkflowDraftRecoveryStorage);
  expect(storage.read().kind).toBe('legacy');
  expect(storage.claimLegacy().ok).toBe(true);
  expect(localStorage.getItem(legacyWorkflowRecoveryKey)).toBeNull();
  expect(storage.read()).toEqual({ kind: 'valid', record: record() });
});
it('failed legacy writes retain the original record and reject completion', () => {
  verify();
  const raw = JSON.stringify({
    formatVersion: 'v1',
    capturedAt: record().capturedAt,
    frame: frame(),
  });
  localStorage.setItem(legacyWorkflowRecoveryKey, raw);
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('controlled storage fault');
  });
  expect(TestBed.inject(WorkflowDraftRecoveryStorage).claimLegacy().ok).toBe(false);
  expect(localStorage.getItem(legacyWorkflowRecoveryKey)).toBe(raw);
});
it('access epoch changes reject old state completions without clearing a newer pending operation', () => {
  verify();
  const state = TestBed.runInInjectionContext(() => new WorkflowEditorState());
  const old = state.startRequest('old', { operation: 'load-library' })!;
  state.finishRequest(old, { kind: 'success', value: { personas: [], workflows: [] } });
  verify();
  state.startRequest('new', { operation: 'load-library' });
  expect(
    state.finishRequest(old, { kind: 'success', value: { personas: [], workflows: [] } }).kind,
  ).toBe('ignored');
  expect(state.busy()).toBe('new');
});
it('locking cannot claim protection when the scoped write fails', () => {
  verify();
  const state = TestBed.runInInjectionContext(() => new WorkflowEditorState());
  state.openWorkflow(saved());
  state.applyEdit({ kind: 'rename', name: 'Retain this applied edit' });
  const before = structuredClone(state.session());
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('controlled storage fault');
  });
  expect(state.prepareAccessLock()).toBe(false);
  expect(state.session()).toEqual(before);
  expect(state.recoveryError()).toContain('could not be written');
});

it('credential input enables verification and is cleared before the response', async () => {
  const fixture = TestBed.createComponent(WorkspaceAccessPage);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const input = el.querySelector('input')!;
  const button = el.querySelector('button')!;
  expect(button.disabled).toBe(true);
  input.value = 'synthetic-key';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await fixture.whenStable();
  expect(button.disabled).toBe(false);
  button.click();
  await fixture.whenStable();
  expect(input.value).toBe('');
  expect(localStorage.length).toBe(0);
  TestBed.inject(HttpTestingController).expectOne('/api/workspace-access').flush(scope);
  await fixture.whenStable();
});
