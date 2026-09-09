import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { TaskDashboard } from './task-dashboard';

const initialTasks = [{ id: 'one', title: 'First task', category: 'general' }];
const updatedTasks = [{ id: 'two', title: 'Updated task', category: 'bug' }];

describe('Task dashboard loading contract', () => {
  let fixture: ComponentFixture<TaskDashboard>;
  let http: HttpTestingController;
  let element: HTMLElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [TaskDashboard],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(TaskDashboard);
    element = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  async function settle(): Promise<void> {
    // HttpTestingController.flush resolves HTTP before the service promise chain.
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(refreshButton().disabled).toBe(false);
    });
    await fixture.whenStable();
    fixture.detectChanges();
  }

  function refreshButton(): HTMLButtonElement {
    const button = element.querySelector<HTMLButtonElement>('.task-toolbar__refresh');
    if (!button) throw new Error('Refresh button is missing.');
    return button;
  }

  it('shows loading until the source returns and then renders the tasks', async () => {
    const request = http.expectOne('tasks.json');
    expect(request.request.method).toBe('GET');
    expect(element.querySelector('[role="status"]')?.textContent).toContain('Loading tasks');
    expect(element.querySelector('app-task-list')).toBeNull();
    expect(refreshButton().disabled).toBe(true);
    refreshButton().click();
    http.expectNone('tasks.json');

    request.flush(initialTasks);
    await settle();
    expect(element.querySelector('app-task-list')?.textContent).toContain('First task');
    expect(element.querySelector('[role="status"]')).toBeNull();
    expect(refreshButton().disabled).toBe(false);
  });

  it('preserves an empty response as empty success', async () => {
    http.expectOne('tasks.json').flush([]);
    await settle();
    expect(element.textContent).toContain('No tasks yet.');
    expect(element.querySelector('app-task-list')).toBeNull();
    expect(element.querySelector('[role="alert"]')).toBeNull();
  });

  it('refreshes from the source and replaces previous tasks', async () => {
    http.expectOne('tasks.json').flush(initialTasks);
    await settle();
    refreshButton().click();
    fixture.detectChanges();
    expect(refreshButton().disabled).toBe(true);
    expect(element.querySelector('app-task-list')).toBeNull();
    http.expectOne('tasks.json').flush(updatedTasks);
    await settle();
    expect(element.textContent).toContain('Updated task');
    expect(element.textContent).not.toContain('First task');

    refreshButton().click();
    http.expectOne('tasks.json').flush([]);
    await settle();
    expect(element.textContent).toContain('No tasks yet.');
    expect(element.querySelector('app-task-list')).toBeNull();
  });

  it('shows a source failure and recovers through Retry', async () => {
    http.expectOne('tasks.json').flush('Unavailable', {
      status: 503,
      statusText: 'Service Unavailable',
    });
    await settle();
    expect(element.querySelector('[role="alert"]')?.textContent).toContain(
      "We couldn't load your tasks.",
    );
    expect(element.textContent).not.toContain('No tasks yet.');
    expect(element.querySelector('app-task-list')).toBeNull();
    const retry = element.querySelector<HTMLButtonElement>('[role="alert"] button');
    if (!retry) throw new Error('Retry button is missing.');
    retry.click();
    fixture.detectChanges();
    expect(element.querySelector('[role="status"]')).not.toBeNull();
    http.expectOne('tasks.json').flush(initialTasks);
    await settle();
    expect(element.querySelector('[role="alert"]')).toBeNull();
    expect(element.textContent).toContain('First task');
  });

  it.each([
    { label: 'non-array', payload: {} },
    { label: 'null entry', payload: [null] },
    { label: 'missing title', payload: [{ id: 'one', category: 'general' }] },
    { label: 'missing id', payload: [{ title: 'First', category: 'general' }] },
    { label: 'missing category', payload: [{ id: 'one', title: 'First' }] },
    { label: 'wrong id type', payload: [{ id: 1, title: 'First', category: 'general' }] },
    { label: 'invalid description', payload: [{ ...initialTasks[0], description: null }] },
  ])('rejects $label instead of reporting empty success', async ({ payload }) => {
    http.expectOne('tasks.json').flush(payload);
    await settle();
    expect(element.querySelector('[role="alert"]')).not.toBeNull();
    expect(element.querySelector('app-task-list')).toBeNull();
    expect(element.textContent).not.toContain('No tasks yet.');
  });
});
