import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

import { Task } from '../../task-ingest/task-ingest';

@Component({
  selector: 'app-task-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ul class="task-list" aria-label="Tasks">
      @for (task of tasks(); track task.id) {
        <li class="task-list__item">
          <button type="button" class="task-list__link" (click)="openTask.emit(task.id)">
            <span class="task-list__title">{{ task.title }}</span>
            <span class="task-list__category">{{ task.category }}</span>
          </button>
        </li>
      }
    </ul>
  `,
  styles: `
    .task-list {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
      margin: 0;
      padding: 0;
      list-style: none;
    }

    .task-list__link {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem;
      width: 100%;
      border: 1px solid #e5e7eb;
      border-radius: 0.375rem;
      padding: 0.75rem 1rem;
      background: #ffffff;
      color: #111827;
      font-size: 0.9375rem;
      text-align: left;
      cursor: pointer;
    }

    .task-list__link:hover {
      background: #f9fafb;
    }

    .task-list__link:focus-visible {
      outline: 2px solid #1d4ed8;
      outline-offset: 2px;
    }

    .task-list__category {
      font-size: 0.8125rem;
      color: #6b7280;
      text-transform: capitalize;
    }
  `,
})
export class TaskList {
  readonly tasks = input.required<readonly Task[]>();

  readonly openTask = output<string>();
}
