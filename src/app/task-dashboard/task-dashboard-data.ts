import { Injectable } from '@angular/core';

import { Task } from '../task-ingest/task-ingest';

const MOCK_TASKS: readonly Task[] = [
  { id: 't1', title: 'Review pull request', category: 'general' },
  { id: 't2', title: 'Fix login redirect bug', category: 'bug' },
  { id: 't3', title: 'Sync with design team', category: 'general' },
];

@Injectable({ providedIn: 'root' })
export class TaskDashboardData {
  // Placeholder source for the `load-tasks` flow: specs/flows/load-tasks.yaml
  // does not exist yet, so there is no flow spec to bind this to.
  async loadTasks(): Promise<readonly Task[]> {
    return MOCK_TASKS;
  }
}
