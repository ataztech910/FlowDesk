import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

export type TaskDashboardState = 'loading' | 'ready' | 'empty' | 'error';

@Component({
  selector: 'app-task-status',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @switch (state()) {
      @case ('loading') {
        <p class="task-status task-status--loading" role="status">Loading tasks…</p>
      }
      @case ('empty') {
        <p class="task-status task-status--empty">No tasks yet.</p>
      }
      @case ('error') {
        <div class="task-status task-status--error" role="alert">
          <p>We couldn't load your tasks.</p>
          <button type="button" class="task-status__retry" (click)="retry.emit()">
            Try again
          </button>
        </div>
      }
    }
  `,
  styles: `
    .task-status {
      margin: 0;
      padding: 1.5rem;
      border-radius: 0.375rem;
      text-align: center;
      color: #6b7280;
    }

    .task-status--error {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 0.75rem;
      color: #b91c1c;
      background: #fef2f2;
    }

    .task-status__retry {
      border: 1px solid #b91c1c;
      border-radius: 0.375rem;
      padding: 0.375rem 0.875rem;
      background: #ffffff;
      color: #b91c1c;
      font-size: 0.875rem;
      font-weight: 500;
      cursor: pointer;
    }

    .task-status__retry:focus-visible {
      outline: 2px solid #b91c1c;
      outline-offset: 2px;
    }
  `,
})
export class TaskStatus {
  readonly state = input.required<TaskDashboardState>();

  readonly retry = output<void>();
}
