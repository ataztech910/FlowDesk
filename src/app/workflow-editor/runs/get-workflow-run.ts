import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { catchError, defer, map, throwError, timeout } from 'rxjs';
import { z } from 'zod';
import { workflowRunSchema } from './workflow-run.schema';
import { RunServiceFailure, runServiceFailure } from './run-service-error.schema';

@Injectable({ providedIn: 'root' })
export class GetWorkflowRun {
  private readonly http = inject(HttpClient);
  execute(runId: unknown) {
    return defer(() => {
      const id = z.uuid().safeParse(runId);
      if (!id.success) throw new RunServiceFailure('invalid-input', 'Provide a valid run UUID.');
      return this.http.get<unknown>(`/api/workflow-runs/${encodeURIComponent(id.data)}`).pipe(
        timeout(5000),
        map((value) => {
          const run = workflowRunSchema.safeParse(value);
          if (!run.success || run.data.id !== id.data)
            throw new RunServiceFailure(
              'invalid-response',
              'The run record or identity is invalid.',
            );
          return run.data;
        }),
      );
    }).pipe(catchError((error: unknown) => throwError(() => runServiceFailure(error, false))));
  }
}
