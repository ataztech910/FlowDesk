import { HttpErrorResponse } from '@angular/common/http';
import { TimeoutError } from 'rxjs';
import { z } from 'zod';

export const runServiceErrorSchema = z
  .strictObject({
    code: z.enum([
      'unauthenticated',
      'forbidden',
      'execution-limit',
      'unsupported-runtime-profile',
      'runtime-unavailable',
      'execution-capacity',
      'submission-conflict',
      'submission-pending',
      'invalid-input',
      'stale-workflow',
      'missing-persona',
      'invalid-graph',
      'not-found',
      'storage-failure',
      'invalid-stored-data',
    ]),
    message: z.string(),
    runId: z.uuid().optional(),
  })
  .superRefine((value, ctx) => {
    if ((value.code === 'submission-pending') !== (value.runId !== undefined))
      ctx.addIssue({ code: 'custom', message: 'Only pending submissions require a run UUID.' });
  });
export type RunServiceError = z.infer<typeof runServiceErrorSchema>;
export class RunServiceFailure extends Error {
  constructor(
    readonly kind: 'invalid-input' | 'invalid-response' | 'transport' | 'timeout' | 'server',
    message: string,
    readonly serverError?: RunServiceError,
  ) {
    super(message);
  }
}
export function runServiceFailure(error: unknown, submitting: boolean): RunServiceFailure {
  if (error instanceof TimeoutError)
    return new RunServiceFailure(
      'timeout',
      submitting
        ? 'Submission wait elapsed; execution may have happened.'
        : 'Result wait elapsed; execution status remains unknown.',
    );
  if (error instanceof RunServiceFailure) return error;
  if (error instanceof HttpErrorResponse) {
    if (error.status === 0)
      return new RunServiceFailure(
        'transport',
        submitting
          ? 'Submission is uncertain. Do not automatically resubmit.'
          : 'The run could not be retrieved. Its execution status is unknown.',
      );
    const parsed = runServiceErrorSchema.safeParse(error.error);
    if (parsed.success) return new RunServiceFailure('server', parsed.data.message, parsed.data);
  }
  return new RunServiceFailure('invalid-response', 'The run service response is invalid.');
}
