import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { Task } from '../task-ingest/task-ingest';

function isTask(value: unknown): value is Task {
  return (
    typeof value === 'object' &&
    value !== null &&
    'id' in value &&
    typeof value.id === 'string' &&
    'title' in value &&
    typeof value.title === 'string' &&
    'category' in value &&
    typeof value.category === 'string' &&
    (!('description' in value) || typeof value.description === 'string')
  );
}

@Injectable({ providedIn: 'root' })
export class TaskDashboardData {
  private readonly http = inject(HttpClient);

  async loadTasks(): Promise<readonly Task[]> {
    const taskPayload = await firstValueFrom(this.http.get<unknown>('tasks.json'));
    if (!Array.isArray(taskPayload) || !taskPayload.every(isTask)) {
      throw new Error('The task source returned an invalid task collection.');
    }
    return taskPayload;
  }
}
