import { TestBed } from '@angular/core/testing';

import { TaskDashboard } from './task-dashboard';
import { TaskDashboardData } from './task-dashboard-data';

const flushMicrotasks = async (): Promise<void> => {
  await Promise.resolve();
  await Promise.resolve();
};

describe('TaskDashboard behavior', () => {
  it('shows the empty state when no tasks exist', async () => {
    await TestBed.configureTestingModule({
      imports: [TaskDashboard],
      providers: [
        {
          provide: TaskDashboardData,
          useValue: {
            loadTasks: vi.fn().mockResolvedValue([]),
          },
        },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(TaskDashboard);
    fixture.detectChanges();
    await fixture.whenStable();
    await flushMicrotasks();
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('No tasks yet.');
    expect(compiled.querySelector('app-task-list')).toBeFalsy();
  });

  it('shows the error state when task loading fails', async () => {
    await TestBed.configureTestingModule({
      imports: [TaskDashboard],
      providers: [
        {
          provide: TaskDashboardData,
          useValue: {
            loadTasks: vi.fn().mockRejectedValue(new Error('load failed')),
          },
        },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(TaskDashboard);
    fixture.detectChanges();
    await fixture.whenStable();
    await flushMicrotasks();
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain("We couldn't load your tasks.");
    expect(compiled.querySelector('[role="alert"]')).toBeTruthy();
  });
});
