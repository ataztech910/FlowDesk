import { HttpErrorResponse } from '@angular/common/http';
import { z } from 'zod';

export const persistenceErrorSchema = z.strictObject({
  code: z.enum([
    'unauthenticated',
    'forbidden',
    'invalid-input',
    'storage-failure',
    'invalid-stored-data',
  ]),
  message: z.string(),
});
export type PersistenceError = z.infer<typeof persistenceErrorSchema>;
export class PersistenceFailure extends Error {
  constructor(
    readonly kind: 'invalid-input' | 'invalid-response' | 'transport' | 'server',
    message: string,
    readonly serverError?: PersistenceError,
  ) {
    super(message);
  }
}
export function persistenceFailure(error: unknown): PersistenceFailure {
  if (error instanceof PersistenceFailure) return error;
  if (error instanceof HttpErrorResponse) {
    if (error.status === 0)
      return new PersistenceFailure('transport', 'The request could not be confirmed.');
    const parsed = persistenceErrorSchema.safeParse(error.error);
    if (parsed.success) return new PersistenceFailure('server', parsed.data.message, parsed.data);
  }
  return new PersistenceFailure('invalid-response', 'The server response is invalid.');
}
