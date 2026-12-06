import fixtures from '../../../../fixtures/ch12-runs.json';
import { workflowRunSchema } from '../runs/workflow-run.schema';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import {
  normalizeWorkflowDescription,
  workflowDescriptionSchema,
} from '../workflow-description.schema';
import { workflowEditingFrameSchema } from './workflow-editing-frame.schema';
import { applyWorkflowDescription } from './apply-workflow-description';
import { applyWorkflowEdit, sameDraft, type EditingSession } from './workflow-editing-transitions';
import { moveWorkflowHistory } from './workflow-history-transitions';
import {
  workflowDraftRecoverySchema,
  legacyWorkflowDraftRecoverySchema,
} from './workflow-draft-recovery.schema';
import {
  WorkflowDraftRecoveryStorage,
  scopedWorkflowRecoveryKey,
  legacyWorkflowRecoveryKey,
} from './workflow-draft-recovery-storage';
import { DesktopDraftStorage, desktopKey } from '../../desktop-pwa/desktop-draft-storage';
import { desktopDraftSchema } from '../../desktop-pwa/desktop-draft.schema';
import { DesktopDraftHandoff } from '../../desktop-pwa/desktop-draft-reconnect';
import { WorkspaceAccess } from '../../workspace-access/workspace-access';
import { workspaceAccessInterceptor } from '../../workspace-access/workspace-access.interceptor';
import { WorkflowEditorState } from './workflow-editor-state';

const scope = {
  workspaceId: 'description-test',
  principalId: 'local-operator',
  canWrite: true,
  canRun: true,
};
const draft = () => ({
  id: 'description-draft',
  name: 'Original',
  nodes: [{ id: 'in', kind: 'input' as const, label: 'Input' }],
  connections: [],
});
const frame = () => workflowEditingFrameSchema.parse({ draft: draft(), selectedNodeId: 'in' });
const session = (): EditingSession => ({
  id: 'session',
  frame: frame(),
  baseline: null,
  undo: [],
  redo: [],
});
const recovery = () => ({
  formatVersion: 'v2' as const,
  ...{ workspaceId: scope.workspaceId, principalId: 'local-operator' as const },
  capturedAt: '2026-11-28T10:00:00.000Z',
  frame: frame(),
  rememberedSaved: { draft: draft(), revision: 'old-revision' },
});
const desktop = () =>
  desktopDraftSchema.parse({
    ...recovery(),
    formatVersion: 'desktop-v1',
    enabledAt: '2026-11-28T09:00:00.000Z',
  });
const key = desktopKey(scope.workspaceId, scope.principalId);
function accept(s: EditingSession, raw: unknown): EditingSession {
  const result = applyWorkflowDescription(s, raw, { resolved: true });
  if (result.kind !== 'accepted') throw Error('Expected accepted description edit');
  return result.session;
}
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
function grant() {
  TestBed.inject(WorkspaceAccess).verify('non-secret-unit-value').subscribe();
  TestBed.inject(HttpTestingController).expectOne('/api/workspace-access').flush(scope);
}

describe('Workflow description evolution', () => {
  it('normalizes explicit input without changing internal whitespace or composition', () => {
    expect(normalizeWorkflowDescription(' \r\nPlan\rReview  work\r\ne\u0301  ')).toEqual({
      ok: true,
      description: 'Plan\nReview  work\ne\u0301',
    });
  });
  it('clears blank input and rejects non-text values', () => {
    expect(normalizeWorkflowDescription(' \r\n ')).toEqual({ ok: true, description: undefined });
    for (const value of [null, undefined, 4, {}, []])
      expect(normalizeWorkflowDescription(value).ok).toBe(false);
  });
  it('counts Unicode code points rather than UTF-16 units', () => {
    expect(normalizeWorkflowDescription('😀'.repeat(1000)).ok).toBe(true);
    expect(normalizeWorkflowDescription('😀'.repeat(1001)).ok).toBe(false);
  });
  it('requires canonical nonempty values when reading stored data', () => {
    for (const value of ['', ' outer ', 'a\rb', 'x'.repeat(1001)])
      expect(workflowDescriptionSchema.safeParse(value).success).toBe(false);
    expect(workflowDescriptionSchema.safeParse('A\nB').success).toBe(true);
  });
  it('does not change a session for unresolved input or invalid description', () => {
    const before = session(),
      copy = structuredClone(before);
    expect(applyWorkflowDescription(before, 'notes', { resolved: false }).kind).toBe('rejected');
    expect(applyWorkflowDescription(before, 'x'.repeat(1001), { resolved: true }).kind).toBe(
      'rejected',
    );
    expect(before).toEqual(copy);
  });
  it('description-only change adds one history frame and preserves selection and graph', () => {
    const before = session(),
      after = accept(before, ' Purpose ');
    expect(after.frame?.draft.description).toBe('Purpose');
    expect(after.undo).toEqual([before.frame]);
    expect(after.frame?.selectedNodeId).toBe('in');
    expect(after.frame?.draft.nodes).toEqual(before.frame?.draft.nodes);
    expect(before.frame?.draft).not.toHaveProperty('description');
    expect(sameDraft(after.frame!.draft, before.frame!.draft)).toBe(false);
  });
  it('equivalent normalized descriptions are no-op', () => {
    const s = accept(session(), 'Purpose');
    expect(applyWorkflowDescription(s, ' Purpose\r\n', { resolved: true }).kind).toBe('no-op');
  });
  it('clear, undo and redo restore value or true absence', () => {
    const described = accept(session(), 'Purpose'),
      cleared = accept(described, ' ');
    expect(cleared.frame!.draft).not.toHaveProperty('description');
    const undo = moveWorkflowHistory(cleared, 'undo');
    expect(undo.kind).toBe('accepted');
    if (undo.kind !== 'accepted') throw Error();
    expect(undo.session.frame?.draft.description).toBe('Purpose');
    const redo = moveWorkflowHistory(undo.session, 'redo');
    if (redo.kind !== 'accepted') throw Error();
    expect(redo.session.frame!.draft).not.toHaveProperty('description');
  });
  it('the common transition cannot bypass canonical validation', () => {
    expect(
      applyWorkflowEdit(session(), { kind: 'describe', description: ' not canonical ' }).kind,
    ).toBe('rejected');
  });
  it('new recovery and desktop schemas accept old absence without adding a property', () => {
    for (const data of [recovery(), desktop()]) {
      const raw = JSON.stringify(data);
      const parsed =
        data.formatVersion === 'v2'
          ? workflowDraftRecoverySchema.parse(data)
          : desktopDraftSchema.parse(data);
      expect(parsed.frame.draft).not.toHaveProperty('description');
      expect(JSON.stringify(data)).toBe(raw);
    }
  });
  it('local reads preserve exact old bytes and reject bad nested description without deletion', () => {
    const data = desktop(),
      raw = JSON.stringify(data, null, 3),
      store = TestBed.inject(DesktopDraftStorage);
    localStorage.setItem(key, raw);
    expect(store.read(key).kind).toBe('valid');
    expect(localStorage.getItem(key)).toBe(raw);
    const invalid = JSON.stringify({
      ...data,
      rememberedSaved: {
        ...data.rememberedSaved!,
        draft: { ...data.rememberedSaved!.draft, description: ' bad ' },
      },
    });
    localStorage.setItem(key, invalid);
    expect(store.read(key).kind).toBe('invalid');
    expect(localStorage.getItem(key)).toBe(invalid);
  });
  it('state description edits use dirty state and scoped recovery without rewriting saved provenance', () => {
    grant();
    const state = TestBed.inject(WorkflowEditorState);
    state.openWorkflow({ draft: draft(), revision: 'old-revision' });
    expect(state.applyDescription('New notes', { resolved: true })).toBe(true);
    expect(state.dirty()).toBe(true);
    const data = state.exportAppliedRecovery();
    expect(data?.frame.draft.description).toBe('New notes');
    expect(data?.rememberedSaved?.draft).not.toHaveProperty('description');
    expect(data?.rememberedSaved?.revision).toBe('old-revision');
  });
  it('legacy claim preserves description but still requires explicit verified operator scope', () => {
    const legacy = {
      formatVersion: 'v1',
      capturedAt: recovery().capturedAt,
      frame: { draft: { ...draft(), description: 'Legacy notes' } },
    };
    expect(legacyWorkflowDraftRecoverySchema.safeParse(legacy).success).toBe(true);
    localStorage.setItem(legacyWorkflowRecoveryKey, JSON.stringify(legacy));
    const store = TestBed.inject(WorkflowDraftRecoveryStorage);
    expect(store.claimLegacy().ok).toBe(false);
    grant();
    expect(store.claimLegacy().ok).toBe(true);
    const saved = JSON.parse(
      localStorage.getItem(scopedWorkflowRecoveryKey(scope.workspaceId, scope.principalId))!,
    );
    expect(saved.frame.draft.description).toBe('Legacy notes');
    expect(saved.formatVersion).toBe('v2');
  });
  it('confirmed desktop write and verified handoff retain distinct applied and saved descriptions', () => {
    grant();
    const data = desktop();
    data.frame.draft.description = 'Applied';
    data.rememberedSaved!.draft.description = 'Saved';
    const storage = TestBed.inject(DesktopDraftStorage);
    expect(storage.write(data).ok).toBe(true);
    const handoff = TestBed.inject(DesktopDraftHandoff);
    expect(handoff.offer(data, TestBed.inject(WorkspaceAccess).epoch()).ok).toBe(true);
    const taken = handoff.take();
    expect(taken?.frame.draft.description).toBe('Applied');
    expect(taken?.rememberedSaved?.draft.description).toBe('Saved');
  });
});

it('reads a historical run without adding metadata or changing input', () => {
  const raw = JSON.stringify(fixtures.approved),
    data = structuredClone(fixtures.approved);
  const parsed = workflowRunSchema.parse(data);
  expect(parsed.snapshot.workflow.draft).not.toHaveProperty('description');
  expect(JSON.stringify(data)).toBe(raw);
});
it('retains new snapshot metadata without changing execution payloads', () => {
  const data = workflowRunSchema.parse(fixtures.approved);
  data.snapshot.workflow.draft.description = 'Recorded purpose';
  expect(workflowRunSchema.parse(data).snapshot.workflow.draft.description).toBe(
    'Recorded purpose',
  );
  expect(data.nodeResults).toEqual(fixtures.approved.nodeResults);
});
