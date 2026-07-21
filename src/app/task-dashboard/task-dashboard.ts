import { ChangeDetectionStrategy, Component, inject, output, signal } from '@angular/core';

import { Task } from '../task-ingest/task-ingest';
import { TaskDashboardData } from './task-dashboard-data';
import { TaskList } from './task-list/task-list';
import { TaskStatus, TaskDashboardState } from './task-status/task-status';
import { TaskToolbar } from './task-toolbar/task-toolbar';

@Component({
  selector: 'app-task-dashboard',
  imports: [TaskToolbar, TaskList, TaskStatus],
  templateUrl: './task-dashboard.html',
  styleUrl: './task-dashboard.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TaskDashboard {
  private readonly taskDashboardData = inject(TaskDashboardData);

  protected readonly state = signal<TaskDashboardState>('loading');
  protected readonly tasks = signal<readonly Task[]>([]);

  readonly startTaskCreation = output<void>();
  readonly openTask = output<string>();

  constructor() {
    this.refresh();
  }

  protected refresh(): void {
    this.state.set('loading');
    this.taskDashboardData
      .loadTasks()
      .then((tasks) => {
        this.tasks.set(tasks);
        this.state.set(tasks.length === 0 ? 'empty' : 'ready');
      })
      .catch(() => {
        this.state.set('error');
      });
  }
}
