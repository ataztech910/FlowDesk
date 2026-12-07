import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { defer, map, type Observable } from 'rxjs';
import { aiResultSchema, taskDraftSchema, type AIResult, type TaskDraft } from './lesson-contracts';

@Injectable({ providedIn: 'root' })
export class AIClassifyService {
  private readonly http = inject(HttpClient);

  classify(draft: TaskDraft): Observable<AIResult> {
    return defer(() =>
      this.http.post<unknown>('/api/lesson/task-classifications', taskDraftSchema.parse(draft)),
    ).pipe(map((value) => aiResultSchema.parse(value)));
  }
}
