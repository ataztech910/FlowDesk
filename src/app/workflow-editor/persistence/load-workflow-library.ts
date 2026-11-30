import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { catchError, map, throwError } from 'rxjs';
import { workflowLibrarySchema } from './workflow-library.schema';
import { PersistenceFailure, persistenceFailure } from './persistence-error.schema';

@Injectable({ providedIn: 'root' })
export class LoadWorkflowLibrary {
  private readonly http = inject(HttpClient);
  execute() {
    return this.http.get<unknown>('/api/workflow-library').pipe(
      map((value) => {
        const response = workflowLibrarySchema.safeParse(value);
        if (!response.success)
          throw new PersistenceFailure('invalid-response', 'The library response is invalid.');
        return response.data;
      }),
      catchError((error: unknown) => throwError(() => persistenceFailure(error))),
    );
  }
}
