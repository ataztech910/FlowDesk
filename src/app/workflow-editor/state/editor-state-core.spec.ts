import { provideTestWorkspaceAccess } from '../../workspace-access/access.testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { WorkflowEditor } from '../workflow-editor';
import { WorkflowEditorState } from './workflow-editor-state';
import { workflowEditingFrameSchema } from './workflow-editing-frame.schema';
import { savedWorkflowSchema } from '../persistence/saved-workflow.schema';
import { sameDraft } from './workflow-editing-transitions';
import fixtures from '../../../../fixtures/ch12-runs.json';

const saved = () => savedWorkflowSchema.parse(fixtures.initial.snapshot.workflow);

beforeEach(() => localStorage.clear());
afterEach(() => localStorage.clear());

describe('Coordinated editor frames', () => {
  it('removes a selected node and attached connections in one accepted frame without mutating its baseline', () => {
    const original = saved();
    const before = JSON.stringify(original);
    const state = TestBed.runInInjectionContext(() => new WorkflowEditorState());
    state.openWorkflow(original);
    state.selectNode('review');
    expect(state.applyEdit({ kind: 'remove-node', id: 'review' })).toBe(true);
    expect(state.draft().nodes.some((n) => n.id === 'review')).toBe(false);
    expect(
      state
        .draft()
        .connections.some((e) => e.sourceNodeId === 'review' || e.targetNodeId === 'review'),
    ).toBe(false);
    expect(state.selectedNode()).toBeNull();
    expect(state.dirty()).toBe(true);
    expect(JSON.stringify(original)).toBe(before);
    expect(state.saved()!.draft.nodes.some((n) => n.id === 'review')).toBe(true);
  });
  it('clears dirty when declared content returns to the confirmed graph without a save', () => {
    const state = TestBed.runInInjectionContext(() => new WorkflowEditorState());
    state.openWorkflow(saved());
    state.applyEdit({ kind: 'rename', name: 'Changed' });
    expect(state.dirty()).toBe(true);
    state.applyEdit({ kind: 'rename', name: saved().draft.name });
    expect(state.dirty()).toBe(false);
    expect(state.saved()!.revision).toBe(saved().revision);
  });
  it('compares declared fields independently of property insertion order', () => {
    const original = saved().draft;
    const reordered = {
      connections: original.connections.map((e) => ({
        targetPort: e.targetPort,
        targetNodeId: e.targetNodeId,
        sourcePort: e.sourcePort,
        sourceNodeId: e.sourceNodeId,
        id: e.id,
      })),
      nodes: original.nodes,
      name: original.name,
      id: original.id,
    };
    expect(sameDraft(original, reordered)).toBe(true);
    expect(sameDraft(original, { ...original, nodes: [...original.nodes].reverse() })).toBe(false);
  });
  it('rejects an operation that breaks connected ports without partially applying it', () => {
    const state = TestBed.runInInjectionContext(() => new WorkflowEditorState());
    state.openWorkflow(saved());
    state.selectNode('plan');
    const before = structuredClone(state.session());
    expect(
      state.applyEdit({
        kind: 'configure-node',
        node: { ...state.selectedNode()!, operation: 'review' },
      }),
    ).toBe(false);
    expect(state.session()).toEqual(before);
    expect(state.graphError()).toContain('port');
  });
  it('permits incomplete frames but rejects duplicate identities and unresolved selection', () => {
    expect(
      workflowEditingFrameSchema.safeParse({
        draft: { id: 'new', name: '', nodes: [], connections: [] },
      }).success,
    ).toBe(true);
    const original = saved().draft;
    expect(
      workflowEditingFrameSchema.safeParse({ draft: original, selectedNodeId: 'missing' }).success,
    ).toBe(false);
    expect(
      workflowEditingFrameSchema.safeParse({
        draft: { ...original, nodes: [...original.nodes, original.nodes[0]] },
      }).success,
    ).toBe(false);
  });
});

describe('State owner and form integration', () => {
  beforeEach(() =>
    TestBed.configureTestingModule({
      imports: [WorkflowEditor],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    }),
  );
  afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
    vi.restoreAllMocks();
  });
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
      fixture.detectChanges();
    };
    const state = fixture.debugElement.injector.get(WorkflowEditorState);
    click(saved().draft.name);
    return { fixture, http, el, state, button, click, fill };
  }
  it('creates independent component-provided owners', () => {
    const a = setup(),
      b = setup();
    expect(a.state).not.toBe(b.state);
    a.state.applyEdit({ kind: 'rename', name: 'Only A' });
    expect(b.state.draft().name).toBe(saved().draft.name);
    expect(b.state.dirty()).toBe(false);
  });
  it('accepts a temporary name on Enter and discards it on Escape', () => {
    const { fixture, el, state, fill, button } = setup();
    fill('workflow-name', 'Temporary');
    expect(state.draft().name).toBe(saved().draft.name);
    expect(button('Save Workflow').disabled).toBe(true);
    el.querySelector('#workflow-name')!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    );
    fixture.detectChanges();
    expect(el.querySelector<HTMLInputElement>('#workflow-name')!.value).toBe(saved().draft.name);
    fill('workflow-name', 'Accepted');
    el.querySelector('#workflow-name')!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
    );
    fixture.detectChanges();
    expect(state.draft().name).toBe('Accepted');
    expect(state.workflows()[0].draft.name).toBe(saved().draft.name);
  });
  it('keeps entered node values and selection when discard is cancelled', () => {
    const { fixture, el, fill, state } = setup();
    el.querySelector<HTMLElement>('[data-node-id="review"]')!.click();
    fixture.detectChanges();
    fill('node-label', 'Unapplied');
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    el.querySelector<HTMLElement>('[data-node-id="plan"]')!.click();
    fixture.detectChanges();
    expect(state.selectedId()).toBe('review');
    expect(el.querySelector<HTMLInputElement>('#node-label')!.value).toBe('Unapplied');
    expect(state.dirty()).toBe(false);
  });
  it('does not reset unapplied node text when a historical result arrives', () => {
    const { fixture, http, el, fill, state, click } = setup();
    el.querySelector<HTMLElement>('[data-node-id="review"]')!.click();
    fixture.detectChanges();
    fill('node-label', 'Keep my text');
    fill('run-id', fixtures.approved.id);
    click('Load Run');
    http.expectOne('/api/workflow-runs/' + fixtures.approved.id).flush(fixtures.approved);
    fixture.detectChanges();
    expect(state.run()!.id).toBe(fixtures.approved.id);
    expect(state.selectedId()).toBe('review');
    expect(el.querySelector<HTMLInputElement>('#node-label')!.value).toBe('Keep my text');
  });
  it('retains valid node selection after save confirmation', () => {
    const { fixture, http, el, state, fill, click } = setup();
    el.querySelector<HTMLElement>('[data-node-id="review"]')!.click();
    fixture.detectChanges();
    fill('node-label', 'Reviewed');
    click('Apply Node Settings');
    click('Save Workflow');
    const pending = http.expectOne('/api/workflows/product-plan');
    pending.flush({ draft: pending.request.body, revision: 'new-revision' });
    fixture.detectChanges();
    expect(state.selectedId()).toBe('review');
    expect(state.dirty()).toBe(false);
    expect(el.querySelector<HTMLInputElement>('#node-label')!.value).toBe('Reviewed');
  });
});

beforeEach(() => TestBed.configureTestingModule({ providers: [provideTestWorkspaceAccess()] }));
