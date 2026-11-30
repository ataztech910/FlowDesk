import type { WorkflowEditor } from './workflow-editor';
import { Routes } from '@angular/router';

export const workflowRoutes: Routes = [
  {
    path: '',
    canDeactivate: [(component: WorkflowEditor) => component.canLeaveWorkspace()],
    title: 'Workflow editor | FlowDesk',
    loadComponent: () => import('./workflow-editor').then((m) => m.WorkflowEditor),
  },
];
