import { inject } from '@angular/core';
import { Router, type CanActivateFn } from '@angular/router';
import { WorkspaceAccess } from './workspace-access';
export const workflowAccessGuard: CanActivateFn = () =>
  inject(WorkspaceAccess).active() || inject(Router).createUrlTree(['/workspace-access']);
