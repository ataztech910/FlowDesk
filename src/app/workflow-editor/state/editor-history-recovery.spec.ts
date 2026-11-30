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
import { WorkflowDraftRecoveryStorage } from './workflow-draft-recovery-storage';
import { workflowDraftRecoverySchema } from './workflow-draft-recovery.schema';
import { savedWorkflowSchema } from '../persistence/saved-workflow.schema';
import fixtures from '../../../../fixtures/ch12-runs.json';

const saved = () => savedWorkflowSchema.parse(fixtures.initial.snapshot.workflow);
const record = () => ({
  formatVersion: 'v2' as const,
  workspaceId: 'test-workspace',
  principalId: 'local-operator' as const,
  capturedAt: '2026-10-12T12:00:00.000Z',
  frame: { draft: saved().draft, selectedNodeId: 'review' },
  rememberedSaved: saved(),
});
const owner = () => TestBed.runInInjectionContext(() => new WorkflowEditorState());
beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('Applied history and local recovery', () => {
  it('protects a newly created empty applied draft without a server save', () => {
    const state = owner();
    state.createWorkflow();
    const stored = JSON.parse(localStorage.getItem(workflowRecoveryKey)!);
    expect(stored.frame.draft).toEqual(state.draft());
    expect(state.dirty()).toBe(true);
    expect(state.saved()).toBeNull();
  });

  it('undoes deletion with original identities and selection without changing the server baseline', () => {
    const state = owner();
    state.openWorkflow(saved());
    state.selectNode('review');
    const frame = structuredClone(state.session().frame);
    state.applyEdit({ kind: 'remove-node', id: 'review' });
    expect(state.moveHistory('undo')).toBe(true);
    expect(state.session().frame).toEqual(frame);
    expect(state.saved()).toEqual(saved());
    expect(state.dirty()).toBe(false);
    expect(localStorage.getItem(workflowRecoveryKey)).toBeNull();
    expect(state.canRedo()).toBe(true);
    state.moveHistory('redo');
    expect(state.selectedId()).toBeNull();
    expect(state.draft().nodes.some((n) => n.id === 'review')).toBe(false);
  });
  it('abandons redo only after a new content-changing edit', () => {
    const state = owner();
    state.openWorkflow(saved());
    state.applyEdit({ kind: 'rename', name: 'First' });
    state.moveHistory('undo');
    state.selectNode('review');
    state.applyEdit({ kind: 'rename', name: saved().draft.name });
    expect(state.canRedo()).toBe(true);
    state.applyEdit({ kind: 'rename', name: 'Another branch' });
    expect(state.canRedo()).toBe(false);
  });
  it('bounds history to the newest fifty frames', () => {
    const state = owner();
    state.openWorkflow(saved());
    for (let n = 1; n <= 51; n++) state.applyEdit({ kind: 'rename', name: 'Name ' + n });
    for (let n = 0; n < 50; n++) expect(state.moveHistory('undo')).toBe(true);
    expect(state.draft().name).toBe('Name 1');
    expect(state.canUndo()).toBe(false);
    expect(state.moveHistory('undo')).toBe(false);
  });
  it('reads an offer before library arrival and restores without a trusted baseline or history', () => {
    const input = record();
    localStorage.setItem(workflowRecoveryKey, JSON.stringify(input));
    const state = owner();
    state.libraryLoaded({ personas: fixtures.initial.snapshot.personas, workflows: [saved()] });
    expect(state.hasDraft()).toBe(false);
    expect(state.hasRecoveryOffer()).toBe(true);
    expect(JSON.parse(localStorage.getItem(workflowRecoveryKey)!)).toEqual(input);
    expect(state.restoreRecovery()).toBe(true);
    expect(state.session().frame).toEqual(input.frame);
    expect(state.saved()).toBeNull();
    expect(state.dirty()).toBe(true);
    expect(state.canUndo()).toBe(false);
    expect(state.canRedo()).toBe(false);
    expect(state.runReady()).toBe(false);
  });
  it('retains remembered provenance through later recovery writes', () => {
    localStorage.setItem(workflowRecoveryKey, JSON.stringify(record()));
    const state = owner();
    state.restoreRecovery();
    state.applyEdit({ kind: 'rename', name: 'Recovered changes' });
    expect(JSON.parse(localStorage.getItem(workflowRecoveryKey)!).rememberedSaved).toEqual(saved());
  });
  it('detects a changed loaded revision only after restoration and preserves restored values', () => {
    localStorage.setItem(workflowRecoveryKey, JSON.stringify(record()));
    const state = owner();
    expect(state.needsOverwrite()).toBe(false);
    state.libraryLoaded({
      personas: fixtures.initial.snapshot.personas,
      workflows: [{ ...saved(), revision: 'newer' }],
    });
    state.restoreRecovery();
    expect(state.needsOverwrite()).toBe(true);
    expect(state.draft()).toEqual(record().frame.draft);
  });
  it('keeps a missing-persona draft recoverable while exposing run findings', () => {
    localStorage.setItem(workflowRecoveryKey, JSON.stringify(record()));
    const state = owner();
    state.libraryLoaded({ personas: [], workflows: [] });
    state.restoreRecovery();
    expect(state.draft().nodes).toHaveLength(6);
    expect(state.draftProblems().some((p) => p.includes('persona'))).toBe(true);
    expect(state.runReady()).toBe(false);
  });
  it.each([
    '{invalid',
    JSON.stringify({ ...record(), formatVersion: 'future' }),
    JSON.stringify({ ...record(), frame: { ...record().frame, selectedNodeId: 'missing' } }),
    JSON.stringify({ ...record(), credentials: 'not allowed' }),
  ])('rejects incompatible records without deleting them (%s)', (raw) => {
    localStorage.setItem(workflowRecoveryKey, raw);
    const storage = TestBed.runInInjectionContext(() => new WorkflowDraftRecoveryStorage());
    expect(storage.read().kind).toBe('invalid');
    expect(localStorage.getItem(workflowRecoveryKey)).toBe(raw);
    expect(owner().hasRecoveryOffer()).toBe(true);
  });
  it('rejects saved provenance for a different workflow', () => {
    expect(
      workflowDraftRecoverySchema.safeParse({
        ...record(),
        rememberedSaved: { ...saved(), draft: { ...saved().draft, id: 'other' } },
      }).success,
    ).toBe(false);
  });
  it('retains an applied edit, history and previous local record after a write failure', () => {
    const state = owner();
    state.openWorkflow(saved());
    state.applyEdit({ kind: 'rename', name: 'Protected' });
    const previous = localStorage.getItem(workflowRecoveryKey);
    const fault = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('controlled');
    });
    state.applyEdit({ kind: 'rename', name: 'Still applied' });
    expect(state.draft().name).toBe('Still applied');
    expect(state.canUndo()).toBe(true);
    expect(localStorage.getItem(workflowRecoveryKey)).toBe(previous);
    expect(state.recoveryError()).toContain('not protected');
    expect(state.recoveryProtected()).toBe(false);
    fault.mockRestore();
    state.retryRecovery();
    expect(JSON.parse(localStorage.getItem(workflowRecoveryKey)!).frame.draft.name).toBe(
      'Still applied',
    );
    expect(state.recoveryError()).toBe('');
  });
  it('keeps valid save confirmation alongside a failed recovery removal and retries removal', () => {
    const state = owner();
    state.openWorkflow(saved());
    state.applyEdit({ kind: 'rename', name: 'New' });
    const fault = vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('controlled');
    });
    state.workflowSaved({ draft: structuredClone(state.draft()), revision: 'confirmed' });
    expect(state.dirty()).toBe(false);
    expect(state.canUndo()).toBe(false);
    expect(state.notice()).toBe('Workflow saved.');
    expect(state.recoveryError()).toContain('old record');
    expect(localStorage.getItem(workflowRecoveryKey)).not.toBeNull();
    fault.mockRestore();
    state.retryRecovery();
    expect(localStorage.getItem(workflowRecoveryKey)).toBeNull();
    expect(state.recoveryError()).toBe('');
  });
  it('blocks replacement after failed discard removal without erasing the active graph', () => {
    const state = owner();
    state.openWorkflow(saved());
    state.applyEdit({ kind: 'rename', name: 'Keep until removed' });
    const frame = structuredClone(state.session().frame);
    const fault = vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('controlled');
    });
    expect(state.prepareReplacement()).toBe(false);
    expect(state.session().frame).toEqual(frame);
    fault.mockRestore();
    state.retryRecovery();
    expect(state.prepareReplacement()).toBe(true);
  });
  it('requires an explicit offer decision after retrying an unread slot', () => {
    localStorage.setItem(workflowRecoveryKey, JSON.stringify(record()));
    const fault = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('controlled');
    });
    const state = owner();
    expect(state.hasRecoveryOffer()).toBe(false);
    expect(state.recoveryError()).toContain('unavailable');
    fault.mockRestore();
    state.retryRecovery();
    expect(state.hasRecoveryOffer()).toBe(true);
    expect(state.hasDraft()).toBe(false);
  });
  it('does not silently overwrite a record belonging to another graph', () => {
    localStorage.setItem(workflowRecoveryKey, JSON.stringify(record()));
    const storage = TestBed.runInInjectionContext(() => new WorkflowDraftRecoveryStorage());
    expect(
      storage.write({
        ...record(),
        frame: { draft: { id: 'other', name: '', nodes: [], connections: [] } },
        rememberedSaved: undefined,
      }).ok,
    ).toBe(false);
    expect(JSON.parse(localStorage.getItem(workflowRecoveryKey)!).frame.draft.id).toBe(
      saved().draft.id,
    );
  });
});

describe('Recovery and history controls', () => {
  beforeEach(() =>
    TestBed.configureTestingModule({
      imports: [WorkflowEditor],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    }),
  );
  afterEach(() => TestBed.inject(HttpTestingController).verify());
  function setup(recovery = false, revision = saved().revision, failLoad = false) {
    if (recovery) localStorage.setItem(workflowRecoveryKey, JSON.stringify(record()));
    const fixture = TestBed.createComponent(WorkflowEditor);
    fixture.detectChanges();
    const http = TestBed.inject(HttpTestingController);
    const load = http.expectOne('/api/workflow-library');
    if (failLoad) load.error(new ProgressEvent('error'));
    else
      load.flush({
        personas: fixtures.initial.snapshot.personas,
        workflows: [{ ...saved(), revision }],
      });
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const button = (name: string) =>
      [...el.querySelectorAll('button')].find((b) => b.textContent?.trim() === name)!;
    const click = (name: string) => {
      button(name).click();
      fixture.detectChanges();
    };
    const state = fixture.debugElement.injector.get(WorkflowEditorState);
    return { fixture, http, el, click, button, state };
  }
  it('cancels history movement without losing unapplied node input', () => {
    const { fixture, el, click, state } = setup();
    click(saved().draft.name);
    el.querySelector<HTMLElement>('[data-node-id="review"]')!.click();
    fixture.detectChanges();
    state.applyEdit({ kind: 'rename', name: 'Applied change' });
    fixture.detectChanges();
    const input = el.querySelector<HTMLInputElement>('#node-label')!;
    input.value = 'Keep unapplied';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    const before = structuredClone(state.session());
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    click('Undo');
    expect(state.session()).toEqual(before);
    expect(input.value).toBe('Keep unapplied');
  });
  it('sends no save when overwrite of a changed revision is declined', () => {
    const { click, http, state } = setup(true, 'newer-server-revision');
    click('Restore local draft');
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    click('Save Workflow');
    http.expectNone('/api/workflows/product-plan');
    expect(state.dirty()).toBe(true);
  });
  it('does not invent library readiness when restoring after a load failure', () => {
    const { fixture, click, state, http, button } = setup(true, saved().revision, true);
    click('Restore local draft');
    expect(state.hasDraft()).toBe(true);
    expect(state.ready()).toBe(false);
    expect(button('Retry loading').disabled).toBe(false);
    click('Retry loading');
    http
      .expectOne('/api/workflow-library')
      .flush({ personas: fixtures.initial.snapshot.personas, workflows: [saved()] });
    fixture.detectChanges();
    expect(state.ready()).toBe(true);
    expect(state.dirty()).toBe(true);
  });
});

beforeEach(() => TestBed.configureTestingModule({ providers: [provideTestWorkspaceAccess()] }));
