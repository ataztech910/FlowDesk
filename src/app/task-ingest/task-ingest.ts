import { Injectable, inject } from '@angular/core';

import { TaskIdGenerator } from './task-id-generator';

export interface TaskDraft {
  readonly title: string;
  readonly description?: string;
}

export interface Task {
  readonly id: string;
  readonly title: string;
  readonly description?: string;
  readonly category: string;
}

interface ValidatedTask extends TaskDraft {}

interface ClassifiedTask extends ValidatedTask {
  readonly category: string;
}

@Injectable({ providedIn: 'root' })
export class TaskIngest {
  private readonly taskIdGenerator = inject(TaskIdGenerator);

  ingest(taskDraft: TaskDraft): Task {
    const validatedTask = this.validateTask(taskDraft);
    const classifiedTask = this.classifyTask(validatedTask);
    return this.createTask(classifiedTask);
  }

  private validateTask(taskDraft: TaskDraft): ValidatedTask {
    if (!taskDraft.title.trim()) {
      throw new Error('taskDraft.title must not be empty.');
    }
    return taskDraft;
  }

  private classifyTask(validatedTask: ValidatedTask): ClassifiedTask {
    const category = validatedTask.title.toLowerCase().includes('bug') ? 'bug' : 'general';
    return { ...validatedTask, category };
  }

  private createTask(classifiedTask: ClassifiedTask): Task {
    return { id: this.taskIdGenerator.generate(), ...classifiedTask };
  }
}
