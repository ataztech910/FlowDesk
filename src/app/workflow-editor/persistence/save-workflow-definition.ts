import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { catchError, defer, map, throwError } from 'rxjs';
import { persistedDraftSchema, savedWorkflowSchema } from './saved-workflow.schema';
import { PersistenceFailure, persistenceFailure } from './persistence-error.schema';

@Injectable({ providedIn: 'root' })
export class SaveWorkflowDefinition {
  private readonly http = inject(HttpClient);
  execute(draft: unknown) {
    return defer(() => {
      const input = persistedDraftSchema.safeParse(draft);
      if (!input.success) throw new PersistenceFailure('invalid-input', 'The workflow is invalid.');
      return this.http
        .put<unknown>(`/api/workflows/${encodeURIComponent(input.data.id)}`, input.data)
        .pipe(
          map((value) => {
            const response = savedWorkflowSchema.safeParse(value);
            if (!response.success || response.data.draft.id !== input.data.id)
              throw new PersistenceFailure('invalid-response', 'The saved workflow is invalid.');
            return response.data;
          }),
        );
    }).pipe(catchError((error: unknown) => throwError(() => persistenceFailure(error))));
  }
}
