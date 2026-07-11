import { ChangeDetectionStrategy, Component, signal } from '@angular/core';

interface Task {
  readonly id: string;
  readonly title: string;
  readonly done: boolean;
}

@Component({
  selector: 'app-task-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 class="task-list__title">Recent Tasks</h2>
    <ul class="task-list">
      @for (task of tasks(); track task.id) {
        <li class="task-list__item">
          <label class="task-list__label">
            <input
              type="checkbox"
              [checked]="task.done"
              (change)="toggleTask(task.id)"
            />
            <span class="task-list__text" [class.task-list__text--done]="task.done">
              {{ task.title }}
            </span>
          </label>
        </li>
      } @empty {
        <li class="task-list__empty">No recent tasks.</li>
      }
    </ul>
  `,
  styles: `
    .task-list__title {
      margin: 0 0 0.75rem;
      font-size: 1rem;
      font-weight: 600;
      color: #111827;
    }

    .task-list {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
      margin: 0;
      padding: 0;
      list-style: none;
    }

    .task-list__label {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      cursor: pointer;
    }

    .task-list__text--done {
      color: #6b7280;
      text-decoration: line-through;
    }

    .task-list__empty {
      color: #6b7280;
    }
  `,
})
export class TaskList {
  protected readonly tasks = signal<readonly Task[]>([
    { id: 't1', title: 'Review pull request', done: false },
    { id: 't2', title: 'Update project roadmap', done: false },
    { id: 't3', title: 'Sync with design team', done: true },
  ]);

  protected toggleTask(id: string): void {
    this.tasks.update((tasks) =>
      tasks.map((task) => (task.id === id ? { ...task, done: !task.done } : task)),
    );
  }
}
