import { provideTestWorkspaceAccess } from '../workspace-access/access.testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { WorkflowEditor } from './workflow-editor';
import fixtures from '../../../fixtures/ch12-runs.json';

beforeEach(() => localStorage.clear());
afterEach(() => localStorage.clear());

describe('Service-backed editor', () => {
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
  function setup(load = true) {
    const fixture = TestBed.createComponent(WorkflowEditor);
    const http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
    const library = http.expectOne('/api/workflow-library');
    if (load)
      library.flush({
        personas: fixtures.initial.snapshot.personas,
        workflows: [fixtures.initial.snapshot.workflow],
      });
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const button = (text: string) => {
      const found = [...el.querySelectorAll('button')].find(
        (item) => item.textContent?.trim() === text,
      );
      if (!found) throw new Error(`Missing button ${text}`);
      return found;
    };
    const click = (text: string) => {
      button(text).click();
      fixture.detectChanges();
    };
    const fill = (id: string, value: string) => {
      const input = el.querySelector<HTMLInputElement>(`#${id}`)!;
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      if (id === 'workflow-name') input.dispatchEvent(new Event('blur'));
      fixture.detectChanges();
    };
    return { fixture, http, el, library, button, click, fill };
  }
  it('blocks initial editing, shows failure without empty data, and retries deliberately', () => {
    const { el, button, library, click, http, fixture } = setup(false);
    expect(button('Create Workflow').disabled).toBe(true);
    expect(el.textContent).toContain('Loading library');
    expect(el.textContent).not.toContain('No saved workflows yet.');
    library.error(new ProgressEvent('error'));
    fixture.detectChanges();
    expect(el.textContent).not.toContain('No saved workflows yet.');
    expect(button('Create Workflow').disabled).toBe(true);
    click('Retry loading');
    http.expectOne('/api/workflow-library').flush({ personas: [], workflows: [] });
    fixture.detectChanges();
    expect(button('Create Workflow').disabled).toBe(false);
    expect(el.textContent).toContain('No saved workflows yet.');
  });
  it('retains draft/revision on failed saves and prevents duplicate writes', () => {
    const { el, http, click, fill, button, fixture } = setup();
    click('Product plan');
    fill('workflow-name', 'Keep my edits');
    expect(button('Reload Library').disabled).toBe(true);
    expect(button('Run Saved Workflow').disabled).toBe(true);
    click('Save Workflow');
    const request = http.expectOne('/api/workflows/product-plan');
    click('Save Workflow');
    http.expectNone('/api/workflows/product-plan');
    expect(el.querySelector<HTMLInputElement>('#workflow-name')!.disabled).toBe(true);
    request.error(new ProgressEvent('error'));
    fixture.detectChanges();
    expect(el.textContent).toContain('Save not confirmed');
    expect(el.textContent).toContain('fixture-revision');
    expect(el.querySelector<HTMLInputElement>('#workflow-name')!.value).toBe('Keep my edits');
    expect(el.textContent).toContain('Unsaved workflow changes.');
    click('Save Workflow');
    const retry = http.expectOne('/api/workflows/product-plan');
    retry.flush({ draft: retry.request.body, revision: 'confirmed-new-revision' });
    fixture.detectChanges();
    expect(el.textContent).toContain('confirmed-new-revision');
    expect(button('Reload Library').disabled).toBe(false);
  });
  it('retains persona form and creation identity after uncertain save', () => {
    const { click, fill, http, el, fixture } = setup();
    click('New Persona');
    for (const [field, value] of Object.entries({
      name: 'New planner',
      role: 'Plan',
      instructions: 'Keep these instructions',
      provider: 'educational',
      model: 'v1',
    }))
      fill(`persona-${field}`, value);
    click('Save Persona');
    const pending = http.expectOne((request) => request.url.startsWith('/api/personas/'));
    const id = pending.request.body.id;
    expect(el.querySelector('fieldset')!.disabled).toBe(true);
    pending.error(new ProgressEvent('error'));
    fixture.detectChanges();
    expect(el.querySelector<HTMLInputElement>('#persona-name')!.value).toBe('New planner');
    click('Save Persona');
    const retry = http.expectOne(`/api/personas/${id}`);
    expect(retry.request.body.id).toBe(id);
    retry.flush(retry.request.body);
    fixture.detectChanges();
    expect(el.querySelector('app-persona-form')).toBeNull();
    expect(el.querySelector(`[data-persona-id="${id}"]`)).not.toBeNull();
    expect(document.activeElement).toBe(el.querySelector('#personas-heading'));
  });
  it('keeps a failed receipt when GET fails and retries GET without another POST', () => {
    const { click, fill, http, fixture, el } = setup();
    click('Product plan');
    fill('run-idea', '; ;');
    click('View Demo Run');
    click('Run Saved Workflow');
    const pending = http.expectOne('/api/workflow-runs');
    click('Run Saved Workflow');
    http.expectNone('/api/workflow-runs');
    pending.flush({ runId: fixtures.failed.id, executor: 'educational-v1', status: 'failed' });
    http.expectOne(`/api/workflow-runs/${fixtures.failed.id}`).error(new ProgressEvent('error'));
    fixture.detectChanges();
    expect(el.textContent).toContain('Receipt:');
    expect(el.textContent).toContain('/ failed');
    click('Retry result');
    http.expectNone('/api/workflow-runs');
    http.expectOne(`/api/workflow-runs/${fixtures.failed.id}`).flush({
      ...fixtures.failed,
      submission: {
        workspaceId: 'test-workspace',
        principalId: 'local-operator',
        submissionId: pending.request.body.submissionId,
      },
    });
    fixture.detectChanges();
    expect(el.textContent).toContain('execution-failed');
    expect(el.querySelector('#demo-step')).toBeNull();
    expect(el.querySelector('#run-step')).not.toBeNull();
  });
  it('asks before replacing unsaved edits and historical GET leaves the draft alone', () => {
    const { click, fill, http, fixture, el } = setup();
    click('Create Workflow');
    fill('workflow-name', 'Unsaved local draft');
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    click('Product plan');
    expect(confirm).toHaveBeenCalled();
    expect(el.querySelector<HTMLInputElement>('#workflow-name')!.value).toBe('Unsaved local draft');
    fill('run-id', fixtures.approved.id);
    click('Load Run');
    http.expectOne(`/api/workflow-runs/${fixtures.approved.id}`).flush(fixtures.approved);
    fixture.detectChanges();
    expect(el.textContent).toContain('Snapshot: Product plan');
    expect(el.querySelector<HTMLInputElement>('#workflow-name')!.value).toBe('Unsaved local draft');
    confirm.mockReturnValue(true);
    click('Product plan');
    expect(el.querySelector<HTMLInputElement>('#workflow-name')!.value).toBe('Product plan');
  });
  it('blocks unapplied node edits and cleans up pending subscriptions on destruction', () => {
    const { click, fill, button, el, fixture, http } = setup();
    click('Product plan');
    el.querySelector<HTMLElement>('[data-node-id="input"]')!.click();
    fixture.detectChanges();
    fill('node-label', 'Unapplied label');
    expect(button('Save Workflow').disabled).toBe(true);
    fill('run-idea', 'An idea');
    expect(button('Run Saved Workflow').disabled).toBe(true);
    fill('run-id', fixtures.approved.id);
    click('Load Run');
    const pending = http.expectOne(`/api/workflow-runs/${fixtures.approved.id}`);
    fixture.destroy();
    expect(pending.cancelled).toBe(true);
  });
  it('does not claim a lost POST response means nothing executed', () => {
    const { click, fill, http, fixture, el } = setup();
    click('Product plan');
    fill('run-idea', 'Idea');
    click('Run Saved Workflow');
    http.expectOne('/api/workflow-runs').error(new ProgressEvent('error'));
    fixture.detectChanges();
    expect(el.textContent).toContain('A run may exist');
    http.expectNone('/api/workflow-runs');
    expect(el.querySelector('#run-step')).toBeNull();
  });
  it('rejects a malformed save confirmation without clearing edits', () => {
    const { click, fill, http, fixture, el } = setup();
    click('Product plan');
    fill('workflow-name', 'Keep this changed name');
    click('Save Workflow');
    const pending = http.expectOne('/api/workflows/product-plan');
    pending.flush({ draft: { ...pending.request.body, id: 'wrong-workflow' }, revision: 'wrong' });
    fixture.detectChanges();
    expect(el.textContent).toContain('Save not confirmed');
    expect(el.textContent).toContain('Unsaved workflow changes.');
    expect(el.querySelector<HTMLInputElement>('#workflow-name')!.value).toBe(
      'Keep this changed name',
    );
    expect(el.textContent).toContain('fixture-revision');
  });
  it('explains stale revision rejection without silently reloading or resubmitting', () => {
    const { click, fill, http, fixture, el } = setup();
    click('Product plan');
    fill('run-idea', 'An idea');
    click('Run Saved Workflow');
    http
      .expectOne('/api/workflow-runs')
      .flush(
        { code: 'stale-workflow', message: 'Revision mismatch' },
        { status: 409, statusText: 'Conflict' },
      );
    fixture.detectChanges();
    expect(el.textContent).toContain('Reload Library deliberately');
    expect(el.querySelector<HTMLInputElement>('#workflow-name')!.value).toBe('Product plan');
    http.expectNone('/api/workflow-runs');
    http.expectNone('/api/workflow-library');
  });
});

beforeEach(() => TestBed.configureTestingModule({ providers: [provideTestWorkspaceAccess()] }));
