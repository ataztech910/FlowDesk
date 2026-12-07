import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { catchError, defer, map, of, switchMap, throwError, type Observable } from 'rxjs';
import { z } from 'zod';
import {
  persistedDraftSchema,
  savedWorkflowSchema,
  type SavedWorkflow,
} from './saved-workflow.schema';
import { PersistenceFailure, persistenceFailure } from './persistence-error.schema';

type ValidatedDraft = z.infer<typeof persistedDraftSchema>;

@Injectable({ providedIn: 'root' })
export class SaveWorkflowDefinition {
  private readonly http = inject(HttpClient);

  execute(draft: unknown): Observable<SavedWorkflow> {
    return defer(() => of(this.validateDraft(draft))).pipe(
      switchMap((validatedDraft) => this.persistDefinition(validatedDraft)),
      catchError((error: unknown) => throwError(() => persistenceFailure(error))),
    );
  }

  private validateDraft(draft: unknown): ValidatedDraft {
    const parsed = persistedDraftSchema.safeParse(draft);
    if (!parsed.success) {
      throw new PersistenceFailure('invalid-input', 'The workflow is invalid.');
    }
    return parsed.data;
  }

  private persistDefinition(validatedDraft: ValidatedDraft): Observable<SavedWorkflow> {
    return this.http
      .put<unknown>(`/api/workflows/${encodeURIComponent(validatedDraft.id)}`, validatedDraft)
      .pipe(
        map((value) => {
          const parsed = savedWorkflowSchema.safeParse(value);
          if (!parsed.success || parsed.data.draft.id !== validatedDraft.id) {
            throw new PersistenceFailure('invalid-response', 'The saved workflow is invalid.');
          }
          return parsed.data;
        }),
      );
  }
}
