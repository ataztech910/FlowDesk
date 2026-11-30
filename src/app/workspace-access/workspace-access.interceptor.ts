import { inject } from '@angular/core';
import { HttpErrorResponse, type HttpInterceptorFn } from '@angular/common/http';
import { catchError, throwError } from 'rxjs';
import { WorkspaceAccess } from './workspace-access';
export const workspaceAccessInterceptor: HttpInterceptorFn = (request, next) => {
  const access = inject(WorkspaceAccess);
  // Credentials are never attached to absolute URLs, another origin or /api-other.
  if (!request.url.startsWith('/api/')) return next(request);
  const epoch = access.epoch();
  const authorization = access.authorization();
  const scoped = authorization
    ? request.clone({ setHeaders: { Authorization: authorization } })
    : request;
  return next(scoped).pipe(
    catchError((error: unknown) => {
      if (error instanceof HttpErrorResponse && error.status === 401) access.suspend(epoch);
      return throwError(() => error);
    }),
  );
};
