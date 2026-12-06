import { workflowRunSchema } from '../workflow-editor/runs/workflow-run.schema';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { of, Subject } from 'rxjs';
import { SwUpdate, type VersionEvent, type UnrecoverableStateEvent } from '@angular/service-worker';
import { DESKTOP_RELOAD, DesktopDelivery } from './desktop-delivery';
import { DesktopLocalWorkspace } from './desktop-local-workspace';
import { DesktopDraftStorage, desktopKey } from './desktop-draft-storage';
import { WorkflowEditor } from '../workflow-editor/workflow-editor';
import { WorkflowEditorState } from '../workflow-editor/state/workflow-editor-state';
import { LoadWorkflowLibrary } from '../workflow-editor/persistence/load-workflow-library';
import { WorkspaceAccess } from '../workspace-access/workspace-access';
import { provideTestWorkspaceAccess, testRecoveryKey } from '../workspace-access/access.testing';
import fixtures from '../../../fixtures/ch12-runs.json';
const initialRun = workflowRunSchema.parse(fixtures.initial);
const ready = {
  type: 'VERSION_READY' as const,
  currentVersion: { hash: 'A' },
  latestVersion: { hash: 'B' },
};
let events: Subject<VersionEvent>,
  unrecoverable: Subject<UnrecoverableStateEvent>,
  reload: ReturnType<typeof vi.fn>,
  check: ReturnType<typeof vi.fn>;
const localRecord = () => ({
  formatVersion: 'desktop-v1' as const,
  workspaceId: 'test-workspace',
  principalId: 'local-operator' as const,
  capturedAt: '2026-11-03T10:00:00.000Z',
  enabledAt: '2026-11-03T10:00:00.000Z',
  frame: { draft: structuredClone(initialRun.snapshot.workflow.draft) },
  rememberedSaved: structuredClone(initialRun.snapshot.workflow),
});
beforeEach(() => {
  localStorage.clear();
  events = new Subject();
  unrecoverable = new Subject();
  reload = vi.fn();
  check = vi.fn().mockResolvedValue(false);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      provideHttpClient(),
      {
        provide: SwUpdate,
        useValue: { isEnabled: true, versionUpdates: events, unrecoverable, checkForUpdate: check },
      },
      { provide: DESKTOP_RELOAD, useValue: reload },
      {
        provide: LoadWorkflowLibrary,
        useValue: {
          execute: () =>
            of({
              personas: initialRun.snapshot.personas,
              workflows: [initialRun.snapshot.workflow],
            }),
        },
      },
    ],
  });
});
afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});
describe('Desktop version decisions', () => {
  it('waits for readiness and Continue editing never reloads', () => {
    const service = TestBed.inject(DesktopDelivery);
    events.next({ type: 'VERSION_DETECTED', version: { hash: 'B' } });
    expect(service.canReload()).toBe(false);
    expect(reload).not.toHaveBeenCalled();
    events.next(ready);
    service.continueEditing();
    expect(service.ready()?.latestVersion.hash).toBe('B');
    expect(service.deferred()).toBe(true);
    expect(reload).not.toHaveBeenCalled();
  });
  it('does not call unsupported service-worker methods', async () => {
    TestBed.overrideProvider(SwUpdate, { useValue: { isEnabled: false, checkForUpdate: check } });
    const service = TestBed.inject(DesktopDelivery);
    await service.check();
    expect(check).not.toHaveBeenCalled();
    expect(service.requestReload(() => true)).toBe(false);
  });
  it('handles check, installation and unrecoverable errors without automatic reload', async () => {
    const service = TestBed.inject(DesktopDelivery);
    check.mockRejectedValue(Error('private detail'));
    await service.check();
    expect(service.error()).toContain('could not be checked');
    expect(service.error()).not.toContain('private detail');
    events.next(ready);
    events.next({
      type: 'VERSION_INSTALLATION_FAILED',
      version: { hash: 'B' },
      error: 'synthetic',
    });
    expect(service.canReload()).toBe(false);
    unrecoverable.next({ type: 'UNRECOVERABLE_STATE', reason: 'synthetic' });
    expect(service.recoveryRequired()).toBe(true);
    expect(service.requestReload(() => false)).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });
  it('rechecks version readiness after protection and does not activate in place', () => {
    const service = TestBed.inject(DesktopDelivery);
    events.next(ready);
    expect(
      service.requestReload(() => {
        events.next({ ...ready, latestVersion: { hash: 'C' } });
        return true;
      }),
    ).toBe(false);
    expect(reload).not.toHaveBeenCalled();
    expect(service.requestReload(() => true)).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
describe('Local update protection', () => {
  function setup() {
    TestBed.inject(DesktopDraftStorage).write(localRecord());
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const f = TestBed.createComponent(DesktopLocalWorkspace);
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    [...el.querySelectorAll('button')]
      .find((b) => b.textContent?.trim() === 'Open local copy')!
      .click();
    f.detectChanges();
    return { f, el, service: TestBed.inject(DesktopDelivery) };
  }
  it('retains unapplied input when the reload decision is cancelled', () => {
    const { f, el, service } = setup();
    const input = el.querySelector<HTMLInputElement>('#local-name')!;
    input.value = 'Unapplied update input';
    input.dispatchEvent(new Event('input'));
    f.detectChanges();
    events.next(ready);
    vi.mocked(window.confirm).mockReturnValueOnce(true).mockReturnValueOnce(false);
    expect(service.requestReload(() => f.componentInstance.prepareUpdateReload())).toBe(false);
    expect(input.value).toBe('Unapplied update input');
    expect(reload).not.toHaveBeenCalled();
  });
  it('blocks on failed local protection while retaining the current frame', () => {
    const { f, el, service } = setup();
    events.next(ready);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw Error('quota');
    });
    expect(service.requestReload(() => f.componentInstance.prepareUpdateReload())).toBe(false);
    expect(el.querySelector<HTMLInputElement>('#local-name')?.value).toBe(
      fixtures.initial.snapshot.workflow.draft.name,
    );
    expect(reload).not.toHaveBeenCalled();
  });
  it('keeps unapplied local description when update discard is cancelled', () => {
    const { f, el, service } = setup();
    events.next(ready);
    const input = el.querySelector<HTMLTextAreaElement>('#local-description')!;
    input.value = 'Unapplied local purpose';
    input.dispatchEvent(new Event('input'));
    f.detectChanges();
    vi.mocked(window.confirm).mockReturnValueOnce(true).mockReturnValueOnce(false);
    expect(service.requestReload(() => f.componentInstance.prepareUpdateReload())).toBe(false);
    expect(input.value).toBe('Unapplied local purpose');
    expect(reload).not.toHaveBeenCalled();
  });
  it('does not accept protection of a frame that changed during confirmation', () => {
    const { f, el, service } = setup();
    const input = el.querySelector<HTMLInputElement>('#local-name')!;
    events.next(ready);
    const original = Storage.prototype.setItem;
    let changed = false;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (
      this: Storage,
      k: string,
      value: string,
    ) {
      original.call(this, k, value);
      if (!changed) {
        changed = true;
        input.value = 'Newer applied frame';
        input.dispatchEvent(new Event('input'));
        [...el.querySelectorAll('button')]
          .find((b) => b.textContent?.trim() === 'Apply name')!
          .click();
      }
    });
    expect(service.requestReload(() => f.componentInstance.prepareUpdateReload())).toBe(false);
    expect(input.value).toBe('Newer applied frame');
    expect(reload).not.toHaveBeenCalled();
  });
});
describe('Verified update protection', () => {
  function setup() {
    TestBed.overrideProvider(WorkspaceAccess, provideTestWorkspaceAccess());
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const f = TestBed.createComponent(WorkflowEditor);
    f.detectChanges();
    const state = f.debugElement.injector.get(WorkflowEditorState);
    state.openWorkflow(structuredClone(initialRun.snapshot.workflow));
    state.applyEdit({ kind: 'rename', name: 'Applied update draft' });
    f.detectChanges();
    return { f, state, service: TestBed.inject(DesktopDelivery) };
  }
  it('confirms scoped recovery without enabling a credential-free desktop copy', () => {
    const { f, service } = setup();
    events.next(ready);
    expect(service.requestReload(() => f.componentInstance.prepareUpdateReload())).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(JSON.parse(localStorage.getItem(testRecoveryKey)!).frame.draft.name).toBe(
      'Applied update draft',
    );
    expect(localStorage.getItem(desktopKey('test-workspace', 'local-operator'))).toBeNull();
  });
  it('rejects an unconfirmed readback and preserves cancelled form input', () => {
    const { f, service } = setup();
    events.next(ready);
    const input = (f.nativeElement as HTMLElement).querySelector<HTMLInputElement>(
      '#workflow-name',
    )!;
    input.value = 'Unapplied';
    input.dispatchEvent(new Event('input'));
    f.detectChanges();
    vi.mocked(window.confirm).mockReturnValueOnce(true).mockReturnValueOnce(false);
    expect(service.requestReload(() => f.componentInstance.prepareUpdateReload())).toBe(false);
    expect(input.value).toBe('Unapplied');
    vi.mocked(window.confirm).mockReturnValue(true);
    localStorage.removeItem(testRecoveryKey);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => undefined);
    expect(service.requestReload(() => f.componentInstance.prepareUpdateReload())).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });
  it('keeps unapplied description when update discard is cancelled', () => {
    const { f, service } = setup();
    events.next(ready);
    const input = (f.nativeElement as HTMLElement).querySelector<HTMLTextAreaElement>(
      '#workflow-description',
    )!;
    input.value = 'Unapplied purpose';
    input.dispatchEvent(new Event('input'));
    f.detectChanges();
    vi.mocked(window.confirm).mockReturnValueOnce(true).mockReturnValueOnce(false);
    expect(service.requestReload(() => f.componentInstance.prepareUpdateReload())).toBe(false);
    expect(input.value).toBe('Unapplied purpose');
    expect(reload).not.toHaveBeenCalled();
  });
  it('blocks in-flight and uncertain submissions', () => {
    const { f, state, service } = setup();
    events.next(ready);
    state.requestStarted('Saving workflow');
    expect(service.requestReload(() => f.componentInstance.prepareUpdateReload())).toBe(false);
    state.requestFinished();
    const el = f.nativeElement as HTMLElement;
    const idea = el.querySelector<HTMLTextAreaElement>('#run-idea');
    expect(idea).toBeTruthy();
    // The real per-editor owner is public only to TypeScript test inspection here.
    const component = f.componentInstance as unknown as {
      retry: { uncertain: { set: (value: boolean) => void } };
    };
    component.retry.uncertain.set(true);
    expect(service.requestReload(() => f.componentInstance.prepareUpdateReload())).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });
  it('keeps pending ownership while another terminal record is inspected', () => {
    const { f, state, service } = setup();
    events.next(ready);
    const pending = structuredClone(initialRun);
    state.submissionPending(pending.id, {
      workflow: pending.snapshot.workflow,
      request: {
        submissionId: crypto.randomUUID(),
        workflowId: pending.snapshot.workflow.draft.id,
        workflowRevision: pending.snapshot.workflow.revision,
        idea: 'test',
      },
    });
    state.beginRetrieval(fixtures.approved.id);
    state.runLoaded({ ...workflowRunSchema.parse(fixtures.approved), id: crypto.randomUUID() });
    expect(state.updateHasPendingRun()).toBe(true);
    expect(service.requestReload(() => f.componentInstance.prepareUpdateReload())).toBe(false);
    state.runLoaded(workflowRunSchema.parse(fixtures.failed));
    expect(state.updateHasPendingRun()).toBe(false);
  });
});
