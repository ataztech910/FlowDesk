import { workflowAccessGuard } from './workspace-access/workflow-access.guard';
import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: 'local-drafts',
    loadComponent: () =>
      import('./desktop-pwa/desktop-local-workspace').then((m) => m.DesktopLocalWorkspace),
    canDeactivate: [
      (component: import('./desktop-pwa/desktop-local-workspace').DesktopLocalWorkspace) =>
        component.canLeaveLocal(),
    ],
    title: 'Local drafts | FlowDesk',
  },
  {
    path: 'workspace-access',
    loadComponent: () =>
      import('./workspace-access/workspace-access-page').then((m) => m.WorkspaceAccessPage),
  },
  {
    path: 'workflows',
    canActivate: [workflowAccessGuard],
    loadChildren: () => import('./workflow-editor/workflow.routes').then((m) => m.workflowRoutes),
  },
  {
    path: '',
    loadComponent: () => import('./dashboard/dashboard').then((m) => m.Dashboard),
  },
  {
    path: 'tasks',
    loadComponent: () => import('./task-dashboard/task-dashboard').then((m) => m.TaskDashboard),
  },
];
