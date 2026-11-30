import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { catchError, defer, map, throwError } from 'rxjs';
import { persistedPersonaSchema } from './workflow-library.schema';
import { PersistenceFailure, persistenceFailure } from './persistence-error.schema';

@Injectable({ providedIn: 'root' })
export class SaveAgentPersona {
  private readonly http = inject(HttpClient);
  execute(persona: unknown) {
    return defer(() => {
      const input = persistedPersonaSchema.safeParse(persona);
      if (!input.success) throw new PersistenceFailure('invalid-input', 'The persona is invalid.');
      return this.http
        .put<unknown>(`/api/personas/${encodeURIComponent(input.data.id)}`, input.data)
        .pipe(
          map((value) => {
            const response = persistedPersonaSchema.safeParse(value);
            if (!response.success || response.data.id !== input.data.id)
              throw new PersistenceFailure('invalid-response', 'The saved persona is invalid.');
            return response.data;
          }),
        );
    }).pipe(catchError((error: unknown) => throwError(() => persistenceFailure(error))));
  }
}
