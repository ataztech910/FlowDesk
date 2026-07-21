import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

@Component({
  selector: 'app-task-toolbar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="task-toolbar" role="toolbar" aria-label="Task dashboard actions">
      <button
        type="button"
        class="task-toolbar__refresh"
        [disabled]="refreshing()"
        (click)="refresh.emit()"
      >
        {{ refreshing() ? 'Refreshing…' : 'Refresh' }}
      </button>
      <button type="button" class="task-toolbar__primary" (click)="startTaskCreation.emit()">
        New Task
      </button>
    </div>
  `,
  styles: `
    .task-toolbar {
      display: flex;
      align-items: center;
      justify-content: flex-end;
      gap: 0.75rem;
    }

    .task-toolbar__refresh {
      border: 1px solid #d1d5db;
      border-radius: 0.375rem;
      padding: 0.5rem 1rem;
      background: #ffffff;
      color: #111827;
      font-size: 0.9375rem;
      font-weight: 500;
      cursor: pointer;
    }

    .task-toolbar__refresh:disabled {
      color: #9ca3af;
      cursor: not-allowed;
    }

    .task-toolbar__primary {
      border: 0;
      border-radius: 0.375rem;
      padding: 0.5rem 1rem;
      background: #1d4ed8;
      color: #ffffff;
      font-size: 0.9375rem;
      font-weight: 500;
      cursor: pointer;
    }

    .task-toolbar__primary:hover {
      background: #1e40af;
    }

    .task-toolbar__refresh:focus-visible,
    .task-toolbar__primary:focus-visible {
      outline: 2px solid #1d4ed8;
      outline-offset: 2px;
    }
  `,
})
export class TaskToolbar {
  readonly refreshing = input(false);

  readonly refresh = output<void>();
  readonly startTaskCreation = output<void>();
}
