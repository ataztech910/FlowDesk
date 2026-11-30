import { provideTestWorkspaceAccess } from '../workspace-access/access.testing';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { of } from 'rxjs';
import { LoadWorkflowLibrary } from './persistence/load-workflow-library';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from '../app.routes';
import { WorkflowEditor } from './workflow-editor';

beforeEach(() => localStorage.clear());
afterEach(() => localStorage.clear());

describe('Workflow shell', () => {
  beforeEach(() =>
    TestBed.configureTestingModule({
      imports: [WorkflowEditor],
      providers: [
        provideRouter(routes),
        provideHttpClient(),
        {
          provide: LoadWorkflowLibrary,
          useValue: { execute: () => of({ personas: [], workflows: [] }) },
        },
      ],
    }),
  );

  it('loads the editor through its lazy route', async () => {
    const harness = await RouterTestingHarness.create('/workflows');
    expect(harness.routeNativeElement?.querySelector('h1')?.textContent).toBe('Workflow editor');
  });

  it('preserves workspace regions and empty state beside local-copy controls', async () => {
    const fixture = TestBed.createComponent(WorkflowEditor);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelectorAll('.editor-layout > section[aria-labelledby]')).toHaveLength(4);
    expect(el.querySelector('#desktop-copy-heading')?.textContent).toContain('Desktop local copy');
    expect(el.textContent).toContain('No workflow selected');
    expect(el.textContent).toContain('No node selected.');
    expect(el.textContent).toContain('Saved records survive reload.');
    expect(el.textContent).toContain('recover applied unsaved edits.');
    expect(el.textContent).toContain('Recorded results identify the executor actually used.');
    expect(el.textContent).not.toContain('No AI model is connected.');
    expect(el.querySelector('a')?.getAttribute('href')).toBe('/tasks');
  });

  it('creates a blank draft and focuses its heading without fabricating results', async () => {
    const fixture = TestBed.createComponent(WorkflowEditor);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    [...el.querySelectorAll('button')]
      .find((button) => button.textContent?.trim() === 'Create Workflow')!
      .click();
    await fixture.whenStable();
    expect(el.querySelector('#canvas-heading')?.textContent).toContain('Untitled workflow');
    expect(document.activeElement).toBe(el.querySelector('#canvas-heading'));
    expect(el.textContent).toContain('Your draft has no nodes.');
    expect(el.querySelector('#inspector-heading')?.textContent?.trim()).toBe('No run to inspect');
    expect(
      [...el.querySelectorAll('button')].some((b) => b.textContent?.trim() === 'Create Workflow'),
    ).toBe(true);
  });

  it('does not retain a draft across a fresh component instance', async () => {
    const first = TestBed.createComponent(WorkflowEditor);
    await first.whenStable();
    [...(first.nativeElement as HTMLElement).querySelectorAll('button')]
      .find((button) => button.textContent?.trim() === 'Create Workflow')!
      .click();
    await first.whenStable();
    first.destroy();
    const next = TestBed.createComponent(WorkflowEditor);
    await next.whenStable();
    expect((next.nativeElement as HTMLElement).textContent).toContain('No workflow selected');
  });
});

beforeEach(() => TestBed.configureTestingModule({ providers: [provideTestWorkspaceAccess()] }));
