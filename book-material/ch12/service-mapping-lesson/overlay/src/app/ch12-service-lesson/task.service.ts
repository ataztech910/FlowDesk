import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { catchError, defer, map, of, switchMap, throwError, type Observable } from 'rxjs';
import { AIClassifyService } from './ai-classify.service';
import {
  taskDraftSchema,
  taskSchema,
  type AIResult,
  type Task,
  type TaskDraft,
} from './lesson-contracts';

@Injectable({ providedIn: 'root' })
export class TaskService {
  private readonly http = inject(HttpClient);
  private readonly classifier = inject(AIClassifyService);

  ingest(draft: unknown): Observable<Task> {
    return defer(() => of(this.validateTask(draft))).pipe(
      switchMap((validatedTask) =>
        this.classifyTask(validatedTask).pipe(
          switchMap((classification) => this.createTask(validatedTask, classification)),
        ),
      ),
      catchError((cause: unknown) =>
        throwError(() => new Error('Task ingest could not be confirmed.', { cause })),
      ),
    );
  }

  private validateTask(draft: unknown): TaskDraft {
    return taskDraftSchema.parse(draft);
  }

  private classifyTask(validatedTask: TaskDraft): Observable<AIResult> {
    return this.classifier.classify(validatedTask);
  }

  private createTask(validatedTask: TaskDraft, classification: AIResult): Observable<Task> {
    return this.http
      .post<unknown>('/api/lesson/tasks', {
        ...validatedTask,
        status: classification.status,
      })
      .pipe(
        map((value) => {
          const task = taskSchema.parse(value);
          if (task.title !== validatedTask.title || task.status !== classification.status) {
            throw new Error('The task response does not match the request.');
          }
          return task;
        }),
      );
  }
}
