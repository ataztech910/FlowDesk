import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { WorkspaceAccess } from '../workspace-access/workspace-access';
import { policyConfig } from './generated-policy-config';
export function makeAuthGuard(policy: {
  fallback: string;
  roles: readonly string[];
}): CanActivateFn {
  return () => {
    const access = inject(WorkspaceAccess),
      context = access.context();
    const role =
      context?.canWrite && context.canRun
        ? 'operator'
        : context && !context.canWrite && !context.canRun
          ? 'reader'
          : null;
    return context && role && (policy.roles.length === 0 || policy.roles.includes(role))
      ? true
      : inject(Router).createUrlTree([policy.fallback]);
  };
}
export const authGuard: CanActivateFn = makeAuthGuard(policyConfig.auth);
