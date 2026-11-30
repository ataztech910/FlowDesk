import { provideTestWorkspaceAccess } from '../workspace-access/access.testing';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { of } from 'rxjs';
import { LoadWorkflowLibrary } from './persistence/load-workflow-library';
import { provideRouter } from '@angular/router';
import type { WorkflowDraft, WorkflowNode, Connection } from './workflow-draft';
import { workflowDraftSchema } from './workflow-draft.schema';
import { connectionProblem, graphProblems, ports } from './workflow-graph.rules';
import { workflowPayloadsSchema } from './workflow-payloads.schema';
import { WorkflowEditor } from './workflow-editor';
import { workflowDemo } from './workflow-demo';
import { WorkflowEditorState } from './state/workflow-editor-state';
import { SubmitWorkflowRun } from './runs/submit-workflow-run';

const nodes: WorkflowNode[] = [
  { id: 'input', label: 'Idea', kind: 'input' },
  { id: 'analyst', label: 'Analyst', kind: 'agent', operation: 'plan', personaId: 'p1' },
  { id: 'reviewer', label: 'Reviewer', kind: 'agent', operation: 'review', personaId: 'p2' },
  { id: 'condition', label: 'Decision', kind: 'condition' },
  { id: 'approved', label: 'Approved', kind: 'output' },
  { id: 'revision', label: 'Revision', kind: 'output' },
];
const edge = (a: string, out: string, b: string, into: string): Connection => ({
  id: a + out + b,
  sourceNodeId: a,
  sourcePort: out,
  targetNodeId: b,
  targetPort: into,
});
const connections = [
  edge('input', 'idea', 'analyst', 'idea'),
  edge('analyst', 'plan', 'reviewer', 'plan'),
  edge('reviewer', 'review', 'condition', 'review'),
  edge('condition', 'approved', 'approved', 'review'),
  edge('condition', 'revision', 'revision', 'review'),
];
const personas = ['p1', 'p2'].map((id) => ({
  id,
  name: id,
  role: 'demo',
  instructions: 'demo',
  modelProfile: { provider: 'demo', model: 'demo' },
}));
const draft: WorkflowDraft = { id: 'd1', name: 'Example', nodes, connections };

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('Workflow contracts and connection rules', () => {
  it('parses the complete graph and reports no structural findings', () => {
    expect(graphProblems(workflowDraftSchema.parse(draft), personas)).toEqual([]);
  });
  it('keeps node operation independent of persona text', () => {
    expect(ports(nodes[1]).outputs[0].contract).toBe('plan');
    expect(ports(nodes[2]).outputs[0].contract).toBe('review');
  });
  it('rejects incompatible, nonexistent, and self connections', () => {
    expect(connectionProblem(nodes, [], edge('input', 'idea', 'reviewer', 'plan'))).toContain(
      'Incompatible',
    );
    expect(connectionProblem(nodes, [], edge('missing', 'idea', 'analyst', 'idea'))).toContain(
      'endpoints',
    );
    expect(connectionProblem(nodes, [], edge('input', 'unknown', 'analyst', 'idea'))).toContain(
      'port',
    );
    expect(connectionProblem(nodes, [], edge('analyst', 'plan', 'analyst', 'idea'))).toContain(
      'itself',
    );
  });
  it('rejects duplicates and occupied inputs', () => {
    expect(connectionProblem(nodes, connections, { ...connections[0], id: 'new' })).toContain(
      'already exists',
    );
    const extra: WorkflowNode = { id: 'second', label: 'Second', kind: 'input' };
    expect(
      connectionProblem([...nodes, extra], connections, edge('second', 'idea', 'analyst', 'idea')),
    ).toContain('already has a source');
  });
  it('rejects a cycle even when all port contracts match', () => {
    const pair: WorkflowNode[] = ['a', 'b'].map((id) => ({ id, label: id, kind: 'condition' }));
    expect(
      connectionProblem(
        pair,
        [edge('a', 'approved', 'b', 'review')],
        edge('b', 'revision', 'a', 'review'),
      ),
    ).toContain('cycle');
  });
  it('detects connections invalidated by changing an operation', () => {
    const changed = nodes.map((n) =>
      n.id === 'analyst' ? { ...n, operation: 'review' as const } : n,
    );
    expect(connectionProblem(changed, [], connections[0])).toContain('port');
  });
  it('reports missing personas, ports and unreachable nodes without modifying a draft', () => {
    const incomplete = { ...draft, connections: [] };
    const before = JSON.stringify(incomplete);
    const problems = graphProblems(incomplete, []);
    expect(problems.some((p) => p.includes('persona'))).toBe(true);
    expect(problems.some((p) => p.includes('connect input'))).toBe(true);
    expect(problems.some((p) => p.includes('unreachable'))).toBe(true);
    expect(JSON.stringify(incomplete)).toBe(before);
  });
  it('reports duplicate IDs and rejects unsupported node kinds', () => {
    expect(
      graphProblems({ ...draft, nodes: [...nodes, nodes[0]] }, personas).some((p) =>
        p.includes('identifiers'),
      ),
    ).toBe(true);
    expect(
      workflowDraftSchema.safeParse({ ...draft, nodes: [{ ...nodes[0], kind: 'script' }] }).success,
    ).toBe(false);
  });
  it('validates actual structured demo payloads and labels the skipped branch', () => {
    const review = JSON.parse(workflowDemo.steps.find((s) => s.id === 'reviewer')!.output);
    expect(workflowPayloadsSchema.shape.review.safeParse(review).success).toBe(true);
    expect(
      workflowPayloadsSchema.shape.review.safeParse({ ...review, approved: 'true' }).success,
    ).toBe(false);
    expect(workflowDemo.steps.find((s) => s.id === 'revision')!.status).toBe('skipped');
    expect(workflowDemo.notice).toContain('Not a run of your current draft');
  });
});

describe('Workflow editor integration', () => {
  beforeEach(() =>
    TestBed.configureTestingModule({
      imports: [WorkflowEditor],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        {
          provide: LoadWorkflowLibrary,
          useValue: { execute: () => of({ personas: [], workflows: [] }) },
        },
      ],
    }),
  );

  async function setup(create = true) {
    const fixture = TestBed.createComponent(WorkflowEditor);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const click = async (text: string) => {
      const button = [...el.querySelectorAll('button')].find((b) => b.textContent?.trim() === text);
      if (!button) throw new Error('Missing button: ' + text);
      button.click();
      await fixture.whenStable();
    };
    const choose = async (selector: string, value: string) => {
      const control = el.querySelector<HTMLSelectElement>(selector)!;
      control.value = value;
      control.dispatchEvent(new Event('change', { bubbles: true }));
      await fixture.whenStable();
    };
    if (create) await click('Create Workflow');
    return { fixture, el, click, choose };
  }

  it('adds, renames, selects and removes a node without stale configuration', async () => {
    const { el, click, fixture } = await setup();
    await click('Add input');
    const id = el.querySelector('[data-node-id]')!.getAttribute('data-node-id');
    const label = el.querySelector<HTMLInputElement>('#node-label')!;
    label.value = 'Product idea';
    label.dispatchEvent(new Event('input', { bubbles: true }));
    el.querySelector('form[aria-label="Node configuration"]')!.dispatchEvent(
      new Event('submit', { bubbles: true, cancelable: true }),
    );
    await fixture.whenStable();
    expect(el.querySelector('[data-node-id]')?.textContent).toContain('Product idea');
    expect(el.querySelector('[data-node-id]')?.getAttribute('data-node-id')).toBe(id);
    await click('Remove Node');
    expect(el.querySelector('[data-node-id]')).toBeNull();
    expect(el.textContent).toContain('No node selected.');
  });

  it('preserves edges after rejection and removes incident edges with a node', async () => {
    const { el, click, choose, fixture } = await setup();
    await click('Add input');
    await click('Add agent');
    const ids = [...el.querySelectorAll('[data-node-id]')].map((n) =>
      n.getAttribute('data-node-id')!,
    );
    await choose('#source-port', ids[0] + ':idea');
    await choose('#target-port', ids[1] + ':idea');
    await click('Connect Ports');
    expect(el.querySelectorAll('.connection-list li')).toHaveLength(1);
    await choose('#source-port', ids[1] + ':plan');
    await choose('#target-port', ids[1] + ':idea');
    await click('Connect Ports');
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('itself');
    expect(el.querySelectorAll('.connection-list li')).toHaveLength(1);
    await click('Remove Node');
    await fixture.whenStable();
    expect(el.querySelectorAll('.connection-list li')).toHaveLength(0);
  });

  it('rejects incompatible ports on different nodes without changing the applied session or submitting a run', async () => {
    const { fixture, el, choose, click } = await setup(false);
    const state = fixture.debugElement.injector.get(WorkflowEditorState);
    state.openWorkflow({ draft: structuredClone(draft), revision: 'r1' });
    state.selectNode('reviewer');
    await fixture.whenStable();
    const before = structuredClone(state.session());
    const submit = vi.spyOn(TestBed.inject(SubmitWorkflowRun), 'execute');
    await choose('#source-port', 'input:idea');
    await choose('#target-port', 'reviewer:plan');
    await click('Connect Ports');
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('Incompatible ports');
    expect(state.session()).toEqual(before);
    expect(el.querySelectorAll('.connection-list li')).toHaveLength(connections.length);
    expect(submit).not.toHaveBeenCalled();
    expect(state.run()).toBeNull();
  });

  it('opens a fixed demo without adding nodes to the draft', async () => {
    const { el, click } = await setup();
    await click('View Demo Run');
    expect(el.querySelector('#inspector-heading')?.textContent).toContain('Demo: product-plan-v1');
    expect(el.textContent).toContain('Not a run of your current draft');
    expect(el.querySelectorAll('[data-node-id]')).toHaveLength(0);
  });

  it('retains unapplied node text when a connection changes the graph', async () => {
    const { el, click, choose, fixture } = await setup();
    await click('Add input');
    await click('Add agent');
    const ids = [...el.querySelectorAll('[data-node-id]')].map((n) =>
      n.getAttribute('data-node-id')!,
    );
    const label = el.querySelector<HTMLInputElement>('#node-label')!;
    label.value = 'Keep this edit';
    label.dispatchEvent(new Event('input', { bubbles: true }));
    await choose('#source-port', ids[0] + ':idea');
    await choose('#target-port', ids[1] + ':idea');
    await click('Connect Ports');
    await fixture.whenStable();
    expect(el.querySelectorAll('.connection-list li')).toHaveLength(1);
    expect(label.value).toBe('Keep this edit');
  });

  it('preserves the full long label in the card and settings', async () => {
    const { el, click, fixture } = await setup();
    await click('Add input');
    const label = 'Long workflow node label '.repeat(30);
    const control = el.querySelector<HTMLInputElement>('#node-label')!;
    control.value = label;
    control.dispatchEvent(new Event('input', { bubbles: true }));
    await click('Apply Node Settings');
    await fixture.whenStable();
    const title = el.querySelector<HTMLElement>('[data-node-id] strong')!;
    expect(title.textContent).toBe(label.trim());
    expect(title.title).toBe(label.trim());
    expect(control.value).toBe(label.trim());
  });

  it('returns focus to source output after removing a connection, including the last', async () => {
    const { el, click, choose } = await setup();
    await click('Add input');
    await click('Add agent');
    await click('Add agent');
    const ids = [...el.querySelectorAll('[data-node-id]')].map((n) =>
      n.getAttribute('data-node-id')!,
    );
    for (const target of ids.slice(1)) {
      await choose('#source-port', ids[0] + ':idea');
      await choose('#target-port', target + ':idea');
      await click('Connect Ports');
    }
    for (const remaining of [1, 0]) {
      el.querySelector<HTMLButtonElement>('.connection-list button')!.focus();
      await click('Remove');
      expect(el.querySelectorAll('.connection-list li')).toHaveLength(remaining);
      expect(document.activeElement).toBe(el.querySelector('#source-port'));
    }
  });

  it('does not reuse an occupied default label after an earlier node is removed', async () => {
    const { el, click, fixture } = await setup();
    await click('Add agent');
    await click('Add agent');
    const first = el.querySelector<HTMLButtonElement>('[data-node-id]')!;
    first.click();
    await fixture.whenStable();
    await click('Remove Node');
    await click('Add agent');
    const labels = [...el.querySelectorAll('[data-node-id] strong')].map((n) =>
      n.textContent?.trim(),
    );
    expect(labels).toEqual(['Agent 2', 'Agent 1']);
    expect(new Set(labels).size).toBe(labels.length);
  });
});

beforeEach(() => TestBed.configureTestingModule({ providers: [provideTestWorkspaceAccess()] }));
