import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { WorkspaceAccess } from '../workspace-access/workspace-access';
import { workspaceAccessInterceptor } from '../workspace-access/workspace-access.interceptor';
import { WorkflowEditorState } from '../workflow-editor/state/workflow-editor-state';
import { DesktopDraftStorage, desktopKey, desktopRecordLimit } from './desktop-draft-storage';
import { DesktopDraftReconnect, DesktopDraftHandoff } from './desktop-draft-reconnect';
import { DesktopLocalWorkspace } from './desktop-local-workspace';
import type { DesktopDraft } from './desktop-draft';
const operator = {
  workspaceId: 'local-test',
  principalId: 'local-operator',
  canWrite: true,
  canRun: true,
};
const record = (): DesktopDraft => ({
  formatVersion: 'desktop-v1',
  workspaceId: 'local-test',
  principalId: 'local-operator',
  enabledAt: '2026-11-03T10:00:00.000Z',
  capturedAt: '2026-11-03T10:00:00.000Z',
  frame: {
    draft: {
      id: 'draft',
      name: 'Original',
      nodes: [{ id: 'in', kind: 'input', label: 'Input' }],
      connections: [],
    },
  },
});
const key = desktopKey('local-test', 'local-operator');
beforeEach(() => {
  localStorage.clear();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      provideHttpClient(withInterceptors([workspaceAccessInterceptor])),
      provideHttpClientTesting(),
      WorkflowEditorState,
    ],
  });
});
afterEach(() => {
  TestBed.inject(HttpTestingController).verify();
  localStorage.clear();
  vi.restoreAllMocks();
});
function grant(scope = operator) {
  TestBed.inject(WorkspaceAccess).verify('non-secret-unit-input').subscribe();
  TestBed.inject(HttpTestingController).expectOne('/api/workspace-access').flush(scope);
}
describe('Desktop copy boundaries', () => {
  it('requires consent and a verified operator without listing protected recovery', () => {
    const store = TestBed.inject(DesktopDraftStorage),
      data = record();
    localStorage.setItem('flowdesk.workflow-draft.v2:local-test:local-operator', '{}');
    expect(store.list().entries).toEqual([]);
    expect(store.prepare(data.frame, undefined, true).ok).toBe(false);
    grant();
    expect(store.prepare(data.frame, undefined, false).ok).toBe(false);
    expect(store.prepare(data.frame, undefined, true).ok).toBe(true);
    expect(store.list().entries.map((e) => e.key)).toEqual([key]);
    expect(localStorage.getItem(key)).not.toContain('non-secret-unit-input');
  });
  it('does not let a verified reader prepare a credential-free copy', () => {
    grant({ ...operator, principalId: 'local-reader', canWrite: false, canRun: false });
    expect(TestBed.inject(DesktopDraftStorage).prepare(record().frame, undefined, true).ok).toBe(
      false,
    );
  });
  it('rejects scope/key mismatch, invalid graph, oversize and unsupported records without deleting data', () => {
    const store = TestBed.inject(DesktopDraftStorage),
      r = record();
    for (const raw of [
      JSON.stringify({ ...r, workspaceId: 'another' }),
      JSON.stringify({ ...r, formatVersion: 'future' }),
      JSON.stringify({ ...r, frame: { ...r.frame, selectedNodeId: 'absent' } }),
      'x'.repeat(desktopRecordLimit + 1),
    ]) {
      localStorage.setItem(key, raw);
      expect(store.read(key).kind).toBe('invalid');
      expect(localStorage.getItem(key)).toBe(raw);
    }
    expect(store.remove('flowdesk.workflow-draft.v2:x:y', true).ok).toBe(false);
    expect(store.remove(key, false).ok).toBe(false);
    expect(store.remove(key, true).ok).toBe(true);
  });
  it('keeps an earlier readable copy on quota failure and reports failed confirmation', () => {
    const store = TestBed.inject(DesktopDraftStorage);
    expect(store.write(record()).ok).toBe(true);
    const before = localStorage.getItem(key);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('quota', 'QuotaExceededError');
    });
    expect(
      store.write({ ...record(), frame: { draft: { ...record().frame.draft, name: 'Latest' } } })
        .ok,
    ).toBe(false);
    expect(localStorage.getItem(key)).toBe(before);
  });
  it('requires replacement consent for another workflow and confirms readback', () => {
    const store = TestBed.inject(DesktopDraftStorage);
    store.write(record());
    const next = { ...record(), frame: { draft: { ...record().frame.draft, id: 'other' } } };
    expect(store.write(next).ok).toBe(false);
    expect(store.write(next, true).ok).toBe(true);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => undefined);
    expect(store.write(record(), true).ok).toBe(false);
  });
  it('synchronizes opted-in connected edits and blocks leave when that copy is stale', () => {
    grant();
    const store = TestBed.inject(DesktopDraftStorage);
    store.write(record());
    const state = TestBed.inject(WorkflowEditorState);
    state.restoreRecovery();
    state.libraryLoaded({ personas: [], workflows: [] });
    state.openWorkflow({ draft: record().frame.draft, revision: 'r1' });
    expect(state.applyEdit({ kind: 'rename', name: 'Connected edit' })).toBe(true);
    const read = store.read(key);
    expect(read.kind === 'valid' && read.record.frame.draft.name).toBe('Connected edit');
    const original = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (
      this: Storage,
      k: string,
      value: string,
    ) {
      if (k === key) throw Error('desktop quota');
      original.call(this, k, value);
    });
    state.applyEdit({ kind: 'rename', name: 'Unprotected latest' });
    expect(state.desktopError()).toBe(true);
    expect(state.prepareAccessLock()).toBe(false);
  });
});
describe('Verified reconnection', () => {
  it('rejects mismatched verification before library access and preserves the local copy', () => {
    const store = TestBed.inject(DesktopDraftStorage);
    store.write(record());
    let message = '';
    TestBed.inject(DesktopDraftReconnect)
      .verify(record(), 'synthetic')
      .subscribe({ error: (e) => (message = e.message) });
    TestBed.inject(HttpTestingController)
      .expectOne('/api/workspace-access')
      .flush({ ...operator, workspaceId: 'other' });
    expect(message).toContain('Scope mismatch');
    expect(TestBed.inject(WorkspaceAccess).active()).toBe(false);
    TestBed.inject(HttpTestingController).expectNone('/api/workflow-library');
    expect(store.read(key).kind).toBe('valid');
  });
  it('compares a new library revision with no PUT or POST and hands off original provenance once', () => {
    const data = { ...record(), rememberedSaved: { draft: record().frame.draft, revision: 'r1' } };
    let review: { epoch: number; message: string } | undefined;
    TestBed.inject(DesktopDraftReconnect)
      .verify(data, 'synthetic')
      .subscribe((value) => (review = value));
    const http = TestBed.inject(HttpTestingController);
    http.expectOne('/api/workspace-access').flush(operator);
    const request = http.expectOne('/api/workflow-library');
    expect(request.request.headers.get('Authorization')).toBe('Bearer synthetic');
    request.flush({ personas: [], workflows: [{ draft: record().frame.draft, revision: 'r2' }] });
    expect(review?.message).toContain('revision changed');
    const service = TestBed.inject(DesktopDraftHandoff);
    expect(service.offer(data, review!.epoch).ok).toBe(true);
    expect(service.take()?.rememberedSaved?.revision).toBe('r1');
    expect(service.take()).toBeNull();
  });
  it('refuses to replace unrelated scoped recovery', () => {
    grant();
    const data = record();
    localStorage.setItem(
      'flowdesk.workflow-draft.v2:local-test:local-operator',
      JSON.stringify({
        ...data,
        enabledAt: undefined,
        formatVersion: 'v2',
        frame: { draft: { ...data.frame.draft, id: 'unrelated' } },
      }),
    );
    expect(
      TestBed.inject(DesktopDraftHandoff).offer(data, TestBed.inject(WorkspaceAccess).epoch()).ok,
    ).toBe(false);
  });
  it('does not clear a newer context when an older library callback is superseded', () => {
    const service = TestBed.inject(DesktopDraftReconnect),
      http = TestBed.inject(HttpTestingController);
    service.verify(record(), 'old').subscribe({ error: () => undefined });
    http.expectOne('/api/workspace-access').flush(operator);
    const pending = http.expectOne('/api/workflow-library');
    grant();
    const epoch = TestBed.inject(WorkspaceAccess).epoch();
    pending.flush({ personas: [], workflows: [] });
    expect(TestBed.inject(WorkspaceAccess).active()).toBe(true);
    expect(TestBed.inject(WorkspaceAccess).epoch()).toBe(epoch);
  });
});
describe('Local-only Angular component', () => {
  it('opens, applies and undoes an edit without HTTP or a grant and blocks leave after failed protection', () => {
    const store = TestBed.inject(DesktopDraftStorage);
    store.write(record());
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const fixture = TestBed.createComponent(DesktopLocalWorkspace);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const click = (name: string) => {
      const b = [...el.querySelectorAll('button')].find((b) => b.textContent?.trim() === name);
      expect(b).toBeTruthy();
      b!.click();
      fixture.detectChanges();
    };
    click('Open local copy');
    const input = el.querySelector<HTMLInputElement>('#local-name')!;
    input.value = 'Offline edit';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    click('Apply name');
    let saved = store.read(key);
    expect(saved.kind === 'valid' && saved.record.frame.draft.name).toBe('Offline edit');
    click('Undo');
    saved = store.read(key);
    expect(saved.kind === 'valid' && saved.record.frame.draft.name).toBe('Original');
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw Error('quota');
    });
    input.value = 'In memory';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    click('Apply name');
    expect(el.textContent).toContain('not protected');
    expect(fixture.componentInstance.canLeaveLocal()).toBe(false);
    expect(TestBed.inject(WorkspaceAccess).active()).toBe(false);
    TestBed.inject(HttpTestingController).expectNone(() => true);
  });
  it('preserves unapplied input when the user cancels navigation', () => {
    TestBed.inject(DesktopDraftStorage).write(record());
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const f = TestBed.createComponent(DesktopLocalWorkspace);
    f.detectChanges();
    [...(f.nativeElement as HTMLElement).querySelectorAll('button')]
      .find((b) => b.textContent?.trim() === 'Open local copy')!
      .click();
    f.detectChanges();
    const input = (f.nativeElement as HTMLElement).querySelector<HTMLInputElement>('#local-name')!;
    input.value = 'Unapplied';
    input.dispatchEvent(new Event('input'));
    f.detectChanges();
    vi.mocked(window.confirm).mockReturnValue(false);
    expect(f.componentInstance.canLeaveLocal()).toBe(false);
    expect(input.value).toBe('Unapplied');
  });
});
