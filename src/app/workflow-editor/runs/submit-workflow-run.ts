import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { catchError, defer, map, throwError, timeout } from 'rxjs';
import { workflowRunRequestSchema } from './workflow-run-request.schema';
import { workflowRunReceiptSchema } from './workflow-run-receipt.schema';
import { RunServiceFailure, runServiceFailure } from './run-service-error.schema';

@Injectable({ providedIn: 'root' })
export class SubmitWorkflowRun {
  private readonly http = inject(HttpClient);
  execute(request: unknown) {
    return defer(() => {
      const input = workflowRunRequestSchema.safeParse(request);
      if (!input.success)
        throw new RunServiceFailure(
          'invalid-input',
          'Provide a saved workflow revision and an idea.',
        );
      return this.http.post<unknown>('/api/workflow-runs', input.data).pipe(
        timeout(130000),
        map((value) => {
          const receipt = workflowRunReceiptSchema.safeParse(value);
          if (!receipt.success)
            throw new RunServiceFailure('invalid-response', 'The run receipt is invalid.');
          return receipt.data;
        }),
      );
    }).pipe(catchError((error: unknown) => throwError(() => runServiceFailure(error, true))));
  }
}
